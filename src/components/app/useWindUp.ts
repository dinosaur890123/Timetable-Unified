"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { holdRing, releaseRing } from "../ring/spin";

const HOLD = 320;

/** For the logo and the Today tab. A tap does what it always did. Holding it winds up the ring, and letting go sets it off. */
export const useWindUp = () => {
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; held: boolean; wound: boolean }>({ held: false, wound: false });
  const letGo = () => {
    clearTimeout(press.current.timer);
    if (press.current.held) releaseRing();
    press.current.held = false;
  };
  useEffect(() => {
    const state = press.current;
    return () => {
      clearTimeout(state.timer);
      if (state.held) releaseRing();
    };
  }, []);
  return {
    draggable: false,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      press.current.wound = false;
      if (event.button || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const { currentTarget, pointerId } = event;
      press.current.timer = setTimeout(() => {
        Object.assign(press.current, { held: true, wound: true });
        try {
          currentTarget.setPointerCapture(pointerId);
        } catch {
          // The finger's already gone.
        }
        holdRing();
      }, HOLD);
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onPointerLeave: () => { if (!press.current.held) letGo(); },
    onContextMenu: (event: MouseEvent) => { if (press.current.held || press.current.wound) event.preventDefault(); },
    // The click that ends a hold isn't a request to go anywhere.
    onClickCapture: (event: MouseEvent) => {
      if (press.current.wound) {
        event.preventDefault();
        event.stopPropagation();
      }
      press.current.wound = false;
    },
  };
};
