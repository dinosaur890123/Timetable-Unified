"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import type { ArcLook, RingField } from "@/components/landing/ringField";
import { prefersReducedMotion, useStage } from "@/components/landing/Stage";
import "./auth.css";

type Mood = {
  /** How much of the form is filled in, 0 to 1. The first arc lights up that far. */
  progress: number;
  /** Something's on its way, so a light goes round. */
  busy: boolean;
  /** It worked: the whole ring is lit. */
  done: boolean;
};

const REST: Mood = { progress: 0, busy: false, done: false };
const LAP_SECONDS = 1.1;

/** The light passing one arc: up quickly, then away slowly. */
const passing = (phase: number) => (phase < 0.12 ? phase / 0.12 : phase < 0.78 ? 1 - (phase - 0.12) / 0.66 : 0);

const lookOf = (mood: Mood, arc: number, still: boolean): ArcLook => {
  // Behind a form the ring is a good deal quieter than on the landing page, with the same loose arc.
  const quiet = { level: 0.4, gone: arc === 3 ? 0.24 : 0 };
  if (mood.done) return { ...quiet, lit: 0.9, elapsed: 1.02 };
  if (mood.busy && !still) {
    const lap = performance.now() / 1000 / LAP_SECONDS;
    return { ...quiet, lit: 0.85 * passing((lap - arc / 5) % 1), elapsed: 1.02 };
  }
  const first = arc === 0 && mood.progress > 0;
  return { ...quiet, lit: first ? 0.8 : 0, elapsed: arc === 0 ? mood.progress : 0 };
};

const RingContext = createContext<(mood: Partial<Mood>) => void>(() => {});

/** Tells the ring how a form is getting on. */
export const useRing = () => useContext(RingContext);

/** The pages with a form on them. They share one of these, so moving between them leaves the ring where it is. */
export const AuthShell = ({ year, children }: { year: number; children: React.ReactNode }) => {
  const stage = useStage();
  const slotRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<RingField | null>(null);
  const mood = useRef<Mood>(REST);

  useEffect(() => {
    const still = prefersReducedMotion();
    fieldRef.current = stage.show({ slot: slotRef.current!, look: arc => lookOf(mood.current, arc, still), attention: 0.35 });
    return () => { fieldRef.current = null; };
  }, [stage]);

  const tell = useMemo(() => (next: Partial<Mood>) => {
    mood.current = { ...mood.current, ...next };
    fieldRef.current?.refresh();
  }, []);

  return (
    <div className="auth">
      <div ref={slotRef} className="auth-ring" aria-hidden="true" />

      <SiteHeader />

      <main className="lp-wrap auth-main">
        <div className="auth-column">
          <RingContext value={tell}>{children}</RingContext>
        </div>
      </main>

      <SiteFooter year={year} />
    </div>
  );
};

export const SiteHeader = () => (
  <header className="lp-header">
    <div className="lp-wrap">
      <Link href="/" className="lp-brand" aria-label="Synchron, back to the start">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG: there's nothing to optimise */}
        <img src="/synchron-ring.svg" alt="" width={28} height={28} />
        <span className="lp-brand__wordmark">
          <span>Synchron</span>
          <span className="lp-brand__school">for SGHS</span>
        </span>
      </Link>
    </div>
  </header>
);

export const SiteFooter = ({ year, current }: { year: number; current?: boolean }) => (
  <footer className="lp-wrap lp-footer">
    <div className="lp-footer__words">
      <span>© Synchron {year}</span>
      <span>Independent, and not run by the school.</span>
    </div>
    <nav aria-label="Footer">
      <Link href="/privacy" aria-current={current ? "page" : undefined}>Privacy</Link>
    </nav>
  </footer>
);
