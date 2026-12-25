"use client";

import { useEffect, useRef } from "react";
import { readClock, secondsUntil, subscribeClock, useNow } from "@/lib/client/clock";
import { duration } from "@/lib/client/format";

/**
 * Time left until a bell. The seconds are written straight to the page, so a tick doesn't render anything. They're quieter than
 * the minutes, and nothing rolls or flashes: it's a clock, not an alarm.
 */
export const Countdown = ({ until }: { until: number }) => {
  const long = useNow((t) => secondsUntil(until, t) >= 3600);
  const spoken = useNow((t) => duration(until - t.minutes));
  const minutes = useRef<HTMLSpanElement>(null);
  const seconds = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const write = () => {
      const left = secondsUntil(until, readClock());
      if (long) {
        const whole = Math.ceil(left / 60);
        if (minutes.current) minutes.current.textContent = String(Math.floor(whole / 60));
        if (seconds.current) seconds.current.textContent = String(whole % 60).padStart(2, "0");
        return;
      }
      if (minutes.current) minutes.current.textContent = String(Math.floor(left / 60));
      if (seconds.current) seconds.current.textContent = `:${String(left % 60).padStart(2, "0")}`;
    };
    write();
    return subscribeClock(write);
  }, [until, long]);

  return (
    <>
      <span className="sr-only">{spoken} left</span>
      <span aria-hidden data-countdown>
        <span ref={minutes} />
        {long && <span className="focus__unit">h</span>}
        <span ref={seconds} className={long ? undefined : "focus__quiet"} />
        {long && <span className="focus__unit">min</span>}
      </span>
    </>
  );
};
