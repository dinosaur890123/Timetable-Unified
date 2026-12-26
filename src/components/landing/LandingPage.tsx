"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { InlineScript } from "./InlineScript";
import type { RingField } from "./ringField";
import { prefersReducedMotion, useStage } from "./Stage";
import {
  angleToTime, clampTime, DAY_END, DAY_START, describeTime, OPENING_TIME, periodFill, PERIODS, timeToAngle,
} from "./sampleDay";
import "./landing.css";

const RING_PHRASES = [
  "ready when you are",
  "planning for you, far",
  "running late, you are?",
  "indexed for you, on-par",
  "even when you are offline.",
];

// The page animates in. This holds the dark over the first paint until that starts (see landing.css), and notes when.
const HOLD_MS = 4000;
const HOLD_FIRST_PAINT = `try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.setAttribute("data-intro",performance.now())}catch(e){}`;

const vars = (values: Record<`--${string}`, number>) => values as CSSProperties;

/** A tick you can feel, on phones that do that. */
const tick = () => {
  try {
    navigator.vibrate?.(4);
  } catch {
    // Not allowed here. It's only a nicety.
  }
};

export const LandingPage = ({ year }: { year: number }) => {
  const stage = useStage();
  const [, setLogoClicks] = useState(0);
  const [useOriginalMark, setUseOriginalMark] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<RingField | null>(null);
  const dialRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const arrives = useRef(false);
  // The words were hidden for so long that the browser let them show. Leave them be.
  const tooLate = useRef(false);
  // What the particles read every frame. Kept out of React state so a frame never costs a render.
  const day = useRef({ minutes: OPENING_TIME, dragging: false, charged: false, angle: 0, intro: -1 });

  const handleLogoClick = () => {
    setLogoClicks(prev => {
      if (prev + 1 >= 3) {
        setUseOriginalMark(true);
        return 0;
      }
      return prev + 1;
    });
  };

  const showTime = useCallback(() => {
    const { minutes } = day.current;
    const { label, detail, left } = describeTime(minutes);
    const angle = timeToAngle(minutes);
    const periodNumber = Math.min(PERIODS.length, Math.max(1, Math.floor(angle / (360 / PERIODS.length)) + 1));
    const periodLabel = RING_PHRASES[periodNumber - 1];
    const centreText = day.current.charged ? "Welcome!" : periodLabel;
    if (labelRef.current && labelRef.current.textContent !== centreText) {
      labelRef.current.textContent = centreText;
    }

    const slider = sliderRef.current;
    const valueKey = `${Math.floor(minutes)}`;
    if (slider && slider.dataset.valueKey !== valueKey) {
      slider.dataset.valueKey = valueKey;
      slider.setAttribute("aria-valuenow", valueKey);
      slider.setAttribute("aria-valuetext", `${periodLabel}, ${label}. ${detail}.${left > 0 ? ` ${Math.ceil(left)} minutes to the bell.` : ""}`);
    }
    const point = fieldRef.current?.ringPoint(angle);
    if (point && knobRef.current) {
      knobRef.current.style.left = `${point.localX / point.width * 100}%`;
      knobRef.current.style.top = `${point.localY / point.width * 100}%`;
    }
  }, []);

  /** Move the sample day. Passing the start or end of a period rings the bell. */
  const moveTo = useCallback((minutes: number) => {
    const before = describeTime(day.current.minutes).live;
    day.current.minutes = clampTime(minutes);
    if (describeTime(day.current.minutes).live !== before) {
      fieldRef.current?.ring(timeToAngle(day.current.minutes));
      if (day.current.dragging) tick();
    }
    fieldRef.current?.refresh();
    showTime();
  }, [showTime]);

  // --lp-t runs 0 to 1 as the page arrives. This only decides where it starts, so nothing shows early; the engine keeps
  // both up to date from its first frame. Where nothing animates the page is simply there, as the server sent it.
  useLayoutEffect(() => {
    const root = rootRef.current!;
    const { documentElement: html } = document;
    const heldAt = html.getAttribute("data-intro");
    if (heldAt) tooLate.current = performance.now() - Number(heldAt) > HOLD_MS - 100;
    arrives.current = stage.isEmpty() && !tooLate.current && !prefersReducedMotion();
    if (arrives.current) root.style.setProperty("--lp-t", "0");
    root.toggleAttribute("data-arriving", arrives.current);
    root.toggleAttribute("data-returning", !stage.isEmpty());
    html.removeAttribute("data-intro");
  }, [stage]);

  useEffect(() => {
    const root = rootRef.current!;
    const reducedMotion = prefersReducedMotion();
    const state = day.current;

    const look = (i: number) => {
      const elapsed = periodFill(state.minutes)[i];
      const live = elapsed > 0 && elapsed < 1;
      return { lit: live ? 1 : 0, elapsed, level: live ? 1 : elapsed >= 1 ? 0.34 : 0.85, gone: PERIODS[i].loose ? 0.24 : 0 };
    };

    const field = stage.show({
      slot: dialRef.current!,
      look,
      onFrame: ({ dt, intro }) => {
        if (state.intro !== intro) {
          state.intro = intro;
          root.style.setProperty("--lp-t", intro.toFixed(4));
          root.toggleAttribute("data-arriving", intro < 1);
        }
        if (reducedMotion || intro < 1) return showTime();
        if (state.dragging) return showTime();
        return moveTo(state.minutes + dt / 60);
      },
    }, arrives.current ? [...root.querySelectorAll("[data-words]")] : []);
    fieldRef.current = field;
    showTime();

    const ticking = reducedMotion ? setInterval(() => { if (!state.dragging) moveTo(state.minutes + 1 / 60); }, 1000) : undefined;
    return () => {
      clearInterval(ticking);
      fieldRef.current = null;
    };
  }, [moveTo, showTime, stage]);

  const pointerAngle = (event: PointerEvent) => {
    const box = dialRef.current!.getBoundingClientRect();
    const degrees = Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180 / Math.PI;
    return (degrees + 360) % 360;
  };
  const startDrag = (event: PointerEvent) => {
    if (event.button) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    tick();
    Object.assign(day.current, { dragging: true, angle: pointerAngle(event) });
    moveTo(angleToTime(day.current.angle));
  };
  const drag = (event: PointerEvent) => {
    if (!day.current.dragging) return;
    // Follow the turn rather than the angle, so going past midnight stops at the end of the day instead of jumping.
    const turn = (pointerAngle(event) - day.current.angle + 540) % 360 - 180;
    day.current.angle += turn;
    moveTo(angleToTime(day.current.angle));
  };
  const endDrag = () => { day.current.dragging = false; };
  const nudge = (event: KeyboardEvent) => {
    const { minutes } = day.current;
    const bells = PERIODS.flatMap(p => [p.start, p.end]);
    const next = ({
      ArrowRight: minutes + 5, ArrowUp: minutes + 5, ArrowLeft: minutes - 5, ArrowDown: minutes - 5,
      PageUp: bells.find(b => b > minutes + 0.01) ?? DAY_END,
      PageDown: bells.findLast(b => b < minutes - 0.5) ?? DAY_START,
      Home: DAY_START, End: DAY_END,
    } as Record<string, number | undefined>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    moveTo(next);
  };

  const setCharge = (on: boolean) => {
    day.current.charged = on;
    fieldRef.current?.setCharge(on);
    showTime();
  };
  const chargeProps = {
    onPointerEnter: () => setCharge(true),
    onPointerLeave: () => setCharge(false),
    onFocus: () => setCharge(true),
    onBlur: () => setCharge(false),
  };

  return (
    <div ref={rootRef} className="lp" style={vars({ "--lp-t": 1 })}>
      <InlineScript code={HOLD_FIRST_PAINT} />

      <header className="lp-header">
        <div className="lp-wrap">
          <button type="button" onClick={handleLogoClick} className="lp-brand" aria-label="Synchron">
            {useOriginalMark ? (
              <span className="lp-mark">
                {[0, 1, 2, 3].map(i => <span key={i} />)}
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- an SVG: there's nothing to optimise
              <img src="/synchron-ring.svg" alt="" width={28} height={28} />
            )}
            <span className="lp-brand__wordmark">
              <span>Synchron</span>
              <span className="lp-brand__school">for SGHS</span>
            </span>
          </button>
        </div>
      </header>

      <main className="lp-wrap lp-main">
        <div className="lp-copy">
          <h1 data-words className="lp-type lp-h1">Synchron.</h1>
          <p className="lp-in lp-lead" style={vars({ "--at": 0.4 })}>
            Your timetable, live. Add it with one screenshot, for Sydney Girls High School.
          </p>
          <div className="lp-in lp-action" style={vars({ "--at": 0.46 })}>
            <span>
              <Link href="/sign-up" className="lp-button" {...chargeProps}>
                Get started
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </span>
          </div>
          <p className="lp-in lp-note" style={vars({ "--at": 0.54 })}>
            Already have an account? <Link href="/sign-in">Sign in</Link>
          </p>
        </div>

        <div ref={dialRef} className="lp-dial">
          <svg className="lp-dial__track" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="43.7" onPointerDown={startDrag} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag} />
          </svg>
          <div
            ref={sliderRef}
            role="slider"
            tabIndex={0}
            aria-label="Time of the sample school day"
            aria-valuemin={DAY_START}
            aria-valuemax={DAY_END}
            aria-valuenow={Math.floor(OPENING_TIME)}
            onKeyDown={nudge}
            className="lp-dial__slider"
          />
          <span ref={knobRef} className="lp-in lp-dial__knob" style={vars({ "--at": 0.8 })} />
          <div className="lp-dial__face" aria-hidden="true">
            <div className="lp-dial__period">
              <span ref={labelRef} data-words className="lp-type">{RING_PHRASES[0]}</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="lp-in lp-wrap lp-footer" style={vars({ "--at": 0.62 })}>
        <div className="lp-footer__words">
          <span>© Synchron {year}</span>
          <span>Independent, and not run by the school.</span>
        </div>
        <nav aria-label="Footer">
          <Link href="/privacy">Privacy</Link>
        </nav>
      </footer>
    </div>
  );
};
