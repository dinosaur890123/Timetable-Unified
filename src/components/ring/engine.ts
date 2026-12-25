import type { RingLook } from "./day-arcs";
import { createRenderer, type Renderer, type Rgb } from "./renderer";
import { spinAt, watchSpin } from "./spin";

/**
 * Draws the ring. There's one engine and one canvas for the whole app: Today borrows it while it's open and gives it back, so
 * going between pages never builds a second one. A minute after it was last used it's let go of.
 */

const FIVE = [0, 1, 2, 3, 4];
const ARCS = FIVE.map((i) => ((36 + 72 * i) * Math.PI) / 180);
const HALF_ARC = (21 * Math.PI) / 180;
const THICKNESS = 0.144; // of the ring's radius, as in the logo
/** The canvas is this much bigger than the ring's own box, so loose grains and the glow have somewhere to go. */
export const OVERSCAN = 1.34;
/** The ring's radius as a share of its box: the outside edge of the arcs touches the sides. */
export const RADIUS = 0.5 / (1 + THICKNESS);

const GATHER_SECONDS = 2.1;
const BREATH_SECONDS = 11; // five and a half breaths a minute, the pace of someone resting
const RESTING = 1000 / 30;
const LEFT_ALONE = 1000 / 20;
const BACKGROUND = 1000 / 12;
const LET_GO_AFTER = 60_000;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const approach = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

export type RingSource = {
  look: () => RingLook;
  festive: () => boolean;
  /** After each frame, so what's drawn over the ring (the knob) can keep up with it. */
  onFrame: () => void;
  /** It can't keep up on this device, or it's gone. Show the still one. */
  onGiveUp: () => void;
  onReady: () => void;
};

type Paint = { neutral: Rgb; lit: Rgb; litHigh: Rgb; warm: Rgb; paper: boolean };

/** Any CSS colour as red, green and blue from 0 to 1. */
const readColour = (() => {
  let ctx: CanvasRenderingContext2D | null = null;
  return (colour: string): Rgb => {
    ctx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    if (!ctx) return [0.9, 0.9, 0.9];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  };
})();

const readPaint = (): Paint => {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const paper = root.dataset.theme === "light";
  const lit = readColour(styles.getPropertyValue("--accent").trim());
  const towards = (colour: Rgb, to: number, by: number): Rgb => colour.map((v) => mix(v, to, by)) as Rgb;
  return {
    paper,
    neutral: paper ? [0.16, 0.135, 0.11] : [0.957, 0.922, 0.855],
    lit: paper ? towards(lit, 0, 0.08) : towards(lit, 0, 0.12),
    litHigh: paper ? lit : towards(lit, 1, 0.22),
    warm: paper ? [0.62, 0.39, 0.02] : [0.98, 0.7, 0.24],
  };
};

const FAIRY = new Float32Array([0.886, 0.227, 0.204, 0.18, 0.627, 0.345, 1, 0.769, 0.361]);

const createEngine = () => {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const count = small ? 13_000 : 24_000;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const renderer: Renderer | null = createRenderer(canvas, count);
  if (!renderer) return null;

  const arc0 = new Float32Array(20);
  const arc1 = new Float32Array(10);
  const hum = new Float32Array(10);
  const plucked = FIVE.map(() => ({ amp: 0, phase: 0 }));
  const pivot = new Float32Array(4);
  const pose = new Float32Array(4);
  const state = new Float32Array(20);
  const waves = new Float32Array(12);
  const pointerOut = new Float32Array(4);
  const pointer = { x: 0, y: 0, px: 0, py: 0, power: 0, held: false, at: -1e9 };
  let paint = readPaint();
  const colours = { neutral: [...paint.neutral] as Rgb, lit: paint.lit, litHigh: paint.litHigh, warm: paint.warm, fairy: FAIRY };

  let host: HTMLElement | null = null;
  let source: RingSource | null = null;
  let box = { w: 0, h: 0 };
  let dpr = 1;
  let raf = 0;
  let lastTick = 0;
  let lastDraw = 0;
  let time = Math.random() * 600;
  let flow = 0;
  let turned = 0;
  let gather = 1;
  let honey = 0;
  let fairy = 0;
  let ink = paint.paper ? 1 : 0;
  let first = true;
  let onScreen = true;
  let nextWave = 0;
  let share = 1;
  let slow = 0;
  let settling = 0;
  let touched = 0;
  let busy = true;
  let lost = false;
  let alive = true;

  const ringBox = () => box.w / OVERSCAN;
  const radius = () => ringBox() * RADIUS;

  const measure = () => {
    if (!host) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width) return;
    box = { w: width, h: height };
    dpr = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.75) * (share < 0.5 ? 0.75 : 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    busy = true;
  };

  const placeRing = (angleOffset: number) => {
    const R = radius();
    const r = R * THICKNESS;
    const L = R * (HALF_ARC + THICKNESS) - r;
    const [cx, cy] = [box.w / 2, box.h / 2];
    ARCS.forEach((home, i) => {
      const angle = home + angleOffset;
      arc0.set([cx + Math.sin(angle) * R, cy - Math.cos(angle) * R, L, r], i * 4);
      arc1.set([angle, 1 / R], i * 2);
    });
    const px = pointer.power * (pointer.px / box.w - 0.5);
    const py = pointer.power * (pointer.py / box.h - 0.5);
    pivot.set([cx, cy, 0.09 - py * 0.26 + Math.sin(time * 0.29) * 0.025, -0.07 + px * 0.26 + Math.sin(time * 0.21) * 0.035]);
    // Enough grains to look solid at this size, and no more.
    const size = ringBox();
    const density = mix(1.75, 0.8, clamp((size - 160) / 300));
    pose.set([clamp(size / 340, 0.66, 1.08), clamp((20 * (L + r) * r * density) / (count * share), 0.03, 1), 1, 1100]);
  };

  /** Where a point on the ring ends up in the ring's own box, with the same tilt and perspective as the shader. */
  const pointAt = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180 + turned;
    const R = radius();
    const [qx, qy] = [Math.sin(angle) * R, -Math.cos(angle) * R];
    const [tx, ty] = [pivot[2], pivot[3]];
    const z1 = Math.sin(tx) * qy;
    const x = Math.cos(ty) * qx + Math.sin(ty) * z1;
    const y = Math.cos(tx) * qy;
    const p = 1100 / (1100 + Math.sin(ty) * qx - Math.cos(ty) * z1);
    return { x: ringBox() / 2 + x * p, y: ringBox() / 2 + y * p };
  };

  const step = (now: number) => {
    if (!source) return;
    const dt = clamp((now - lastDraw) / 1000, 0, 0.1);
    lastDraw = now;
    time += dt;
    const spin = spinAt(now);
    const whirl = Math.min(1, spin.speed / 16);
    turned = spin.angle;
    placeRing(turned);

    const look = source.look();
    const jump = first ? 1e4 : 1;
    let moving = false;
    look.arcs.forEach(({ lit, elapsed, level, loose }, i) => {
      [lit, elapsed, level, Math.max(loose, whirl * 0.32)].forEach((goal, n) => {
        const at = i * 4 + n;
        const before = state[at];
        state[at] = approach(before, goal, [3.4, 14, 3, spin.active ? 5 : 1.1][n] * jump, dt || 0.016);
        if (Math.abs(state[at] - goal) > 0.01) moving = true;
      });
      const string = plucked[i];
      string.phase += dt;
      string.amp *= Math.exp(-dt * 2.8);
      hum[i * 2] = string.amp * Math.cos(string.phase * (30 + i * 3.5));
      hum[i * 2 + 1] = string.amp * 0.35 * Math.cos(string.phase * (83 + i * 7));
    });
    honey = approach(honey, look.honey, 1.5 * jump, dt || 0.016);
    if (Math.abs(honey - look.honey) > 0.01) moving = true;
    else honey = look.honey;
    fairy = approach(fairy, source.festive() ? 1 : 0, 1.2 * jump, dt || 0.016);
    const paper = paint.paper ? 1 : 0;
    ink = approach(ink, paper, 12 * jump, dt || 0.016);
    if (Math.abs(ink - paper) < 0.004) ink = paper;
    paint.neutral.forEach((v, n) => { colours.neutral[n] = approach(colours.neutral[n], v, 10 * jump, dt || 0.016); });
    first = false;

    gather = Math.min(1, gather + dt / GATHER_SECONDS);
    flow += dt * 0.0035;
    const here = now - pointer.at < 1600;
    // Held down, it eases off, so dragging the ring doesn't scatter the arc being read.
    pointer.power = approach(pointer.power, here ? (pointer.held ? 0.15 : 1) : 0, pointer.held ? 14 : here ? 5 : 1.4, dt);
    pointer.px = approach(pointer.px, pointer.x, 10, dt);
    pointer.py = approach(pointer.py, pointer.y, 10, dt);
    pointerOut.set([pointer.px, pointer.py, pointer.power, clamp(ringBox() * 0.11, 24, 48)]);
    for (let i = 0; i < 3; i++) {
      waves[i * 4 + 2] += dt;
      if (waves[i * 4 + 2] > 3) waves[i * 4 + 3] = 0;
    }

    renderer.draw({
      width: box.w, height: box.h, dpr, time, flow, gather, honey, cell: radius() * 0.066, ink, fairy, share,
      breath: Math.sin((time * 2 * Math.PI) / BREATH_SECONDS), glow: share > 0.5 ? 0.24 : 0,
      arc0, arc1, hum, pivot, pose, state, pointer: pointerOut, waves, colours,
    });
    source.onFrame();
    busy = moving || spin.active || gather < 1 || ink !== paper || pointer.power > 0.04 || waves.some((v, n) => n % 4 === 3 && v > 0) || plucked.some((s) => s.amp > 0.2);
  };

  const giveUp = () => {
    alive = false;
    stop();
    source?.onGiveUp();
  };

  const loop = (now: number) => {
    raf = 0;
    if (!alive || !host || !onScreen || lost) return;
    raf = requestAnimationFrame(loop);
    const tick = now - lastTick;
    lastTick = now;
    // If the device can't keep up, use fewer grains, then no glow, then leave it to the still picture. The page comes first.
    // The first moments don't count, because everything's busy when a page opens.
    if (now > settling) slow = tick > 45 && tick < 500 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 24) {
      slow = 0;
      share *= 0.6;
      settling = now + 600;
      if (share < 0.2) return giveUp();
      measure();
    }
    const wait = !document.hasFocus() ? BACKGROUND : now - touched > 45_000 ? LEFT_ALONE : RESTING;
    if (busy || now - lastDraw >= wait - 4) step(now);
  };
  const run = () => {
    if (raf || !alive || !host || !onScreen || lost || document.hidden) return;
    lastTick = performance.now();
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const ripple = (x: number, y: number, strength: number) => {
    waves.set([x, y, 0, strength], nextWave * 4);
    nextWave = (nextWave + 1) % 3;
    busy = true;
  };

  // ---- What it listens to, only while it's on a page
  const onPointerMove = (event: PointerEvent) => {
    touched = performance.now();
    if (event.pointerType === "touch" && !event.buttons) return;
    const rect = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
    if (x < -120 || y < -120 || x > rect.width + 120 || y > rect.height + 120) return;
    if (touched - pointer.at > 1600) Object.assign(pointer, { px: x, py: y });
    Object.assign(pointer, { x, y, held: event.buttons > 0, at: touched });
  };
  const onVisible = () => (document.hidden ? stop() : run());
  const onTouch = () => { touched = performance.now(); };
  const onPress = (event: PointerEvent) => { onTouch(); pointer.held = event.type === "pointerdown"; };
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    stop();
    if (host) delete host.dataset.live;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    try {
      renderer.restore();
    } catch {
      return giveUp();
    }
    measure();
    if (host) host.dataset.live = "";
    run();
  });

  const resized = new ResizeObserver(() => { measure(); if (host && !raf && onScreen) step(performance.now()); });
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) run();
    else stop();
  });
  const themed = new MutationObserver(() => {
    paint = readPaint();
    Object.assign(colours, { lit: paint.lit, litHigh: paint.litHigh, warm: paint.warm });
    busy = true;
  });
  let unwatchSpin = () => {};

  const detach = () => {
    if (!host) return;
    stop();
    resized.disconnect();
    seen.disconnect();
    themed.disconnect();
    unwatchSpin();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerdown", onPress);
    window.removeEventListener("pointerup", onPress);
    window.removeEventListener("keydown", onTouch);
    delete host.dataset.live;
    canvas.remove();
    host = null;
    source = null;
  };

  return {
    ok: () => alive,
    attach: (to: HTMLElement, from: RingSource, settle: boolean) => {
      detach();
      host = to;
      source = from;
      host.prepend(canvas);
      onScreen = true;
      first = true;
      paint = readPaint();
      Object.assign(colours, { neutral: [...paint.neutral], lit: paint.lit, litHigh: paint.litHigh, warm: paint.warm });
      gather = settle ? 0 : 1;
      waves.fill(0);
      slow = 0;
      touched = lastTick = lastDraw = performance.now();
      settling = lastDraw + 1500;
      measure();
      // Drawn now, not next frame, so coming back to the page there's never a gap.
      step(lastDraw);
      host.dataset.live = "";
      from.onReady();
      resized.observe(canvas);
      seen.observe(to);
      themed.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });
      unwatchSpin = watchSpin((what) => {
        if (what === "release") ripple(box.w / 2, box.h / 2, 0.7);
        busy = true;
        run();
      });
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerdown", onPress, { passive: true });
      window.addEventListener("pointerup", onPress, { passive: true });
      window.addEventListener("keydown", onTouch, { passive: true });
      run();
    },
    detach,
    pointAt,
    /** Something changed that it should catch up with quickly. */
    nudge: () => { busy = true; run(); },
    /** The bell: a ripple out of one place on the ring, and every arc hums. */
    ring: (degrees: number, strength = 1) => {
      const at = pointAt(degrees);
      const margin = (box.w - ringBox()) / 2;
      ripple(at.x + margin, at.y + margin, strength);
      plucked.forEach((s) => Object.assign(s, { amp: Math.max(s.amp, radius() * 0.03 * strength), phase: 0 }));
    },
    destroy: () => {
      detach();
      alive = false;
      renderer.destroy();
    },
  };
};

export type RingEngine = NonNullable<ReturnType<typeof createEngine>>;

let shared: RingEngine | null = null;
let impossible = false;
let letGo: ReturnType<typeof setTimeout> | undefined;

/** The engine, made on first use. Null when this device can't, and it isn't asked twice. */
export const borrowRing = (): RingEngine | null => {
  clearTimeout(letGo);
  if (impossible) return null;
  if (shared && !shared.ok()) {
    shared.destroy();
    shared = null;
    impossible = true;
    return null;
  }
  if (!shared) {
    try {
      shared = createEngine();
    } catch (error) {
      console.warn("The day ring is staying still:", error);
    }
    impossible = !shared;
  }
  return shared;
};

export const returnRing = () => {
  shared?.detach();
  clearTimeout(letGo);
  letGo = setTimeout(() => {
    shared?.destroy();
    shared = null;
  }, LET_GO_AFTER);
};
