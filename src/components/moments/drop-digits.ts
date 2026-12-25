/**
 * The Friday bell. The countdown's digits shake loose, fall off the page, bounce once and burst into dots. Ported from Synchron.
 */
const GRAVITY = 2700;
const SHAKE = 0.42;

export type Measured = { left: number; top: number; height: number; size: number; tracking: number; font: string; colour: string };
type Digit = { letter: string; x: number; y: number; vx: number; vy: number; turn: number; spin: number; wait: number; bounces: number; gone: boolean };
type Dot = { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; lit: boolean };

/** Where the countdown is and how it's set, taken while it's still on the page. */
export const measureCountdown = (): Measured | null => {
  const el = [...document.querySelectorAll<HTMLElement>("[data-countdown]")].find((node) => node.offsetWidth > 0);
  if (!el) return null;
  const box = el.getBoundingClientRect();
  if (box.bottom < 0 || box.top > window.innerHeight) return null;
  const style = getComputedStyle(el);
  const size = parseFloat(style.fontSize);
  return {
    left: box.left, top: box.top, height: box.height, size, tracking: parseFloat(style.letterSpacing) || 0,
    font: `${style.fontWeight} ${size}px ${style.fontFamily}`, colour: style.color,
  };
};

/** The points that make up one character, around its own middle. */
const dotsOf = (letter: string, { font, size }: Measured): [number, number][] => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(size * 1.6);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  Object.assign(ctx, { font, textAlign: "center", textBaseline: "alphabetic" });
  ctx.fillText(letter, canvas.width / 2, canvas.height / 2 + size * 0.36);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const step = Math.max(2, Math.round(size / 24));
  const dots: [number, number][] = [];
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) if (data[(y * canvas.width + x) * 4 + 3] > 120) dots.push([x - canvas.width / 2, y - canvas.height / 2]);
  }
  return dots;
};

export const dropDigits = (at: Measured, text = "0:00") => {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.fridayBell = "";
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "60", pointerEvents: "none" });
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.remove();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const [w, h] = [window.innerWidth, window.innerHeight];
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  const tabs = document.querySelector<HTMLElement>(".tabs")?.offsetHeight ?? 0;
  const floor = h - (tabs || 20); // on a phone they land on the tab bar

  ctx.font = at.font;
  let x = at.left;
  const digits = [...text].map((letter, i): Digit => {
    const { width } = ctx.measureText(letter);
    const digit = { letter, x: x + width / 2, y: at.top + at.height / 2, vx: 0, vy: 0, turn: 0, spin: 0, wait: SHAKE + i * 0.085, bounces: 0, gone: false };
    x += width + at.tracking;
    return digit;
  });
  const dots: Dot[] = [];
  const throwDots = (points: [number, number][], digit: Digit, { lift, spread, life }: { lift: number; spread: number; life: number }) => {
    const [c, s] = [Math.cos(digit.turn), Math.sin(digit.turn)];
    for (const [px, py] of points) {
      const [rx, ry] = [px * c - py * s, px * s + py * c];
      const speed = spread * (0.35 + Math.random());
      const away = Math.atan2(ry - at.size * 0.3, rx + (Math.random() - 0.5) * at.size * 0.5);
      dots.push({
        x: digit.x + rx, y: digit.y + ry, vx: Math.cos(away) * speed + digit.vx * 0.4, vy: Math.sin(away) * speed - lift * Math.random(),
        r: (at.size / 30) * (0.6 + Math.random() * 0.8), age: 0, life: life * (0.6 + Math.random() * 0.7), lit: Math.random() < 0.34,
      });
    }
  };

  let last = performance.now();
  let time = 0;
  const step = (now: number) => {
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    time += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    Object.assign(ctx, { font: at.font, textAlign: "center", textBaseline: "alphabetic", fillStyle: at.colour });
    digits.forEach((digit, i) => {
      if (digit.gone) return;
      let shake = 0;
      if (time < digit.wait) shake = Math.sin(time * 95 + i * 2) * 0.09 * Math.min(1, time / 0.12);
      else {
        if (!digit.vy && !digit.bounces) Object.assign(digit, { vy: -170, vx: (i - 1.5) * 34, spin: (i % 2 ? 1 : -1) * (1.4 + i * 0.5) });
        digit.vy += GRAVITY * dt;
        digit.x += digit.vx * dt;
        digit.y += digit.vy * dt;
        digit.turn += digit.spin * dt;
        if (digit.y + at.size * 0.38 > floor && digit.vy > 0) {
          digit.y = floor - at.size * 0.38;
          digit.bounces += 1;
          const points = dotsOf(digit.letter, at);
          if (digit.bounces === 1) {
            throwDots(points.filter((_, n) => n % 9 === 0), digit, { lift: 160, spread: 150, life: 0.5 });
            Object.assign(digit, { vy: -Math.max(620, digit.vy * 0.46), vx: digit.vx * 1.5, spin: -digit.spin * 1.5 });
          } else {
            throwDots(points, digit, { lift: 860, spread: 300, life: 1.25 });
            digit.gone = true;
            return;
          }
        }
      }
      ctx.save();
      ctx.translate(digit.x, digit.y);
      ctx.rotate(digit.turn + shake);
      ctx.fillText(digit.letter, 0, at.size * 0.36);
      ctx.restore();
    });

    for (let i = dots.length - 1; i >= 0; i--) {
      const dot = dots[i];
      dot.age += dt;
      if (dot.age > dot.life) {
        dots.splice(i, 1);
        continue;
      }
      dot.vy += GRAVITY * 0.42 * dt;
      dot.vx *= 1 - 0.9 * dt;
      dot.x += dot.vx * dt;
      dot.y += dot.vy * dt;
      if (dot.y > floor && dot.vy > 0) Object.assign(dot, { y: floor, vy: -dot.vy * 0.38, vx: dot.vx * 0.7 });
      const left = 1 - dot.age / dot.life;
      ctx.globalAlpha = Math.min(1, left * 2);
      ctx.fillStyle = dot.lit ? accent : at.colour;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.r * (0.5 + 0.5 * left), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (dots.length || digits.some((d) => !d.gone)) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
};
