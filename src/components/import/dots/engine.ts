import { FRAGMENT, VERTEX } from "./shaders";

/**
 * Turns a screenshot into the week. It lies exactly over the picture, comes apart into dots, waits, and then every dot goes to the
 * class it was part of. It draws over the whole window for as long as it takes and not a moment longer, and then lets go of everything.
 *
 * It's a flourish. Everything it does can be interrupted, and wherever it can't run or can't keep up, `onGiveUp` is called and the page
 * simply fades instead.
 */

export type Area = { left: number; top: number; width: number; height: number };
/** One class: where it is in the picture (as shares of it), and the block it becomes. */
export type Landing = { from: { x: number; y: number; w: number; h: number }; to: Area; colour: string; /** Seconds to wait before setting off. */ after: number };

export type Dots = {
  /** The dots set off. Resolves when they've arrived, or been told to stop. */
  land: (landings: Landing[]) => Promise<void>;
  /** Puts the picture back together. */
  gather: () => Promise<void>;
  /** Fades out what's drawn and lets go. */
  leave: (ms: number) => void;
  destroy: () => void;
};

type Options = {
  picture: Blob;
  /** Where the picture is on screen now. Asked every frame, so it can scroll or resize underneath. */
  stage: () => Area | null;
  /** The corners of the picture, and of a class, in pixels. */
  corners: { from: number; to: number };
  /** It's covering the picture, so the real one can be hidden. */
  onReady: () => void;
  onGiveUp: () => void;
};

export const LAND_SECONDS = 0.92;
const LOOSEN_SECONDS = 1.15;
const LENS_SECONDS = 2.9;
const LENS_REST = 0.75;
const MOST_TILES = 15_000;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

const compile = (gl: WebGL2RenderingContext) => {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed to compile");
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Program failed to link");
  return program;
};

/** Any CSS colours as red, green and blue from 0 to 1. */
const readColours = (colours: string[]) => {
  const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  return colours.map((colour): [number, number, number] => {
    if (!context) return [0.5, 0.5, 0.5];
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  });
};

/** The colour there's most of, which in a screenshot is what's behind everything. */
const commonest = (bitmap: ImageBitmap): [number, number, number] => {
  const size = 48;
  const context = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d", { willReadFrequently: true });
  if (!context) return [0, 0, 0];
  context.imageSmoothingEnabled = false;
  context.drawImage(bitmap, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  const seen = new Map<number, { n: number; at: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const near = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const found = seen.get(near);
    if (found) found.n++;
    else seen.set(near, { n: 1, at: i });
  }
  const { at } = [...seen.values()].reduce((a, b) => (b.n > a.n ? b : a));
  return [data[at] / 255, data[at + 1] / 255, data[at + 2] / 255];
};

/** How many tiles across and down: fine enough to be dots, and few enough for a phone. */
export const tilesFor = (width: number, height: number) => {
  const wanted = clamp(width / 165, 3.6, 6.5);
  const size = Math.max(wanted, Math.sqrt((width * height) / MOST_TILES));
  return { across: Math.max(1, Math.round(width / size)), down: Math.max(1, Math.round(height / size)) };
};

/** A dot that grows much bigger than this looks like a blob, so it comes apart into a few. */
const BIGGEST_DOT = 11;
const PER_DOT = 14;

/** For each dot, where it goes. A class's dots keep their places in it, so it arrives in one piece. */
export const planLanding = (tiles: { across: number; down: number }, landings: Omit<Landing, "colour">[], colours: [number, number, number][]) => {
  const { across, down } = tiles;
  const plan: number[] = [];
  const taken = new Uint8Array(across * down);
  landings.forEach(({ from, to, after }, n) => {
    const x0 = clamp(Math.round(from.x * across), 0, across - 1);
    const y0 = clamp(Math.round(from.y * down), 0, down - 1);
    const columns = clamp(Math.round((from.x + from.w) * across) - x0, 1, across - x0);
    const rows = clamp(Math.round((from.y + from.h) * down) - y0, 1, down - y0);
    const split = (length: number) => clamp(Math.round(length / BIGGEST_DOT), 1, 4);
    const [wide, tall] = [split(to.width / columns), split(to.height / rows)];
    const [w, h] = [to.width / columns / wide, to.height / rows / tall];
    for (let row = 0; row < rows * tall; row++) {
      for (let column = 0; column < columns * wide; column++) {
        const [x, y] = [x0 + Math.floor(column / wide), y0 + Math.floor(row / tall)];
        taken[y * across + x] = 1;
        plan.push(to.left + (column + 0.5) * w, to.top + (row + 0.5) * h, w / 2, h / 2, to.left, to.top, to.width, to.height, ...colours[n], after, x, y);
      }
    }
  });
  taken.forEach((used, i) => { if (!used) plan.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, i % across, Math.floor(i / across)); });
  return new Float32Array(plan);
};

export const createDots = async ({ picture, stage, corners, onReady, onGiveUp }: Options, signal: AbortSignal): Promise<Dots | null> => {
  const first = stage();
  if (!first || typeof createImageBitmap !== "function") return null;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "dots";
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const release = () => gl.getExtension("WEBGL_lose_context")?.loseContext();

  const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 3 : 2);
  // The size it's shown at, so the first frame looks just like the page's own picture.
  const bitmap = await createImageBitmap(picture, { resizeWidth: Math.max(1, Math.round(first.width * dpr)), resizeHeight: Math.max(1, Math.round(first.height * dpr)), resizeQuality: "high" }).catch(() => null);
  if (!bitmap || signal.aborted) {
    bitmap?.close();
    release();
    return null;
  }

  const behind = commonest(bitmap);
  let program: WebGLProgram;
  let texture: WebGLTexture;
  let plan: WebGLBuffer;
  const tiles = tilesFor(first.width, first.height);
  let count = tiles.across * tiles.down;
  try {
    program = compile(gl);
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    plan = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, plan);
    gl.bufferData(gl.ARRAY_BUFFER, planLanding(tiles, [], []), gl.STATIC_DRAW);
    for (const [index, size] of [[1, 4], [2, 4], [3, 4], [4, 2]]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, PER_DOT * 4, (index - 1) * 16);
      gl.vertexAttribDivisor(index, 1);
    }
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  } catch (error) {
    console.warn("The picture is staying whole:", error);
    release();
    return null;
  } finally {
    bitmap.close();
  }

  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
    return places.get(name) ?? null;
  };
  const [ground] = readColours([getComputedStyle(document.documentElement).getPropertyValue("--ground").trim()]);
  const lod = Math.max(0, Math.log2((first.width * dpr) / tiles.across));
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");

  let area = first;
  let raf = 0;
  let last = performance.now();
  let time = 0;
  let loose = 0;
  let gathering = false;
  let lensOn = 0;
  let land = 0;
  let landing: (() => void) | null = null;
  let gathered: (() => void) | null = null;
  let slow = 0;
  let alive = true;

  let resized = true;
  const onResize = () => { resized = true; };
  const measure = () => {
    if (!resized) return;
    resized = false;
    const [w, h] = [window.innerWidth, window.innerHeight];
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  };

  const draw = () => {
    measure();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const f = (name: string, value: number) => gl.uniform1f(at(name), value);
    gl.uniform2f(at("uView"), canvas.width / dpr, canvas.height / dpr);
    gl.uniform4f(at("uStage"), area.left, area.top, area.width, area.height);
    gl.uniform2f(at("uTiles"), tiles.across, tiles.down);
    gl.uniform3fv(at("uGround"), ground);
    gl.uniform3fv(at("uBehind"), behind);
    // One long glide from side to side, then a breath.
    const beat = LENS_SECONDS + LENS_REST;
    const pass = clamp(((time - LOOSEN_SECONDS * 0.8) % beat) / LENS_SECONDS);
    f("uTime", time); f("uLoose", loose); f("uLens", -0.24 + 1.48 * inOut(pass)); f("uLensOn", time > LOOSEN_SECONDS * 0.8 ? lensOn : 0);
    f("uLand", land); f("uLod", lod); f("uDpr", dpr); f("uCornerFrom", corners.from); f("uCornerTo", corners.to);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  };

  const destroy = () => {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(raf);
    signal.removeEventListener("abort", destroy);
    window.removeEventListener("resize", onResize);
    canvas.remove();
    release();
    canvas.width = canvas.height = 0;
    landing?.();
    gathered?.();
  };
  const giveUp = () => {
    destroy();
    onGiveUp();
  };

  const loop = (now: number) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const tick = now - last;
    last = now;
    const dt = Math.min(tick, 50) / 1000;
    time += dt;
    // The first moments don't count, because opening a picture keeps everything busy.
    if (time > 0.6 && !landing) slow = tick > 48 && tick < 500 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 14 || gl.isContextLost()) return giveUp();
    loose = gathering ? Math.max(0, loose - dt / 0.4) : Math.min(1, loose + dt / LOOSEN_SECONDS);
    lensOn = clamp(lensOn + (landing || gathering ? -dt / 0.22 : dt / 0.5));
    if (landing) land += dt;
    else area = stage() ?? area; // while it's waiting, it follows the page
    draw();
    if (landing && land >= LAND_SECONDS) {
      const done = landing;
      landing = null;
      cancelAnimationFrame(raf);
      done();
    }
    if (gathering && loose === 0) {
      cancelAnimationFrame(raf);
      gathered?.();
      gathered = null;
    }
  };

  canvas.addEventListener("webglcontextlost", () => { if (alive) giveUp(); });
  signal.addEventListener("abort", destroy);
  window.addEventListener("resize", onResize);
  if (quiet.matches) {
    destroy();
    return null;
  }
  document.body.append(canvas);
  area = stage() ?? area;
  draw();
  onReady();
  raf = requestAnimationFrame(loop);

  return {
    land: (landings) =>
      new Promise((resolve) => {
        if (!alive || !landings.length) return resolve();
        gl.bindBuffer(gl.ARRAY_BUFFER, plan);
        const going = planLanding(tiles, landings, readColours(landings.map((l) => l.colour)));
        gl.bufferData(gl.ARRAY_BUFFER, going, gl.STATIC_DRAW);
        count = going.length / PER_DOT;
        last = performance.now();
        landing = resolve;
      }),
    gather: () =>
      new Promise((resolve) => {
        if (!alive) return resolve();
        gathering = true;
        gathered = resolve;
      }),
    leave: (ms) => {
      if (!alive) return;
      cancelAnimationFrame(raf);
      const fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: "ease", fill: "forwards" });
      fade.onfinish = destroy;
      fade.oncancel = destroy;
    },
    destroy,
  };
};
