import { createDarkroom, link, type Darkroom, type Light, type Program, type Rgb } from "../dots/darkroom";
import { FRAGMENT, TEXT_VERTEX, VERTEX } from "./shaders";
import { FIVE, mix } from "./maths";

export type Frame = {
  width: number; height: number; dpr: number; ground: Rgb; light: Light;
  time: number; flow: number; intro: number; seen: number; grain: number; share: number; shift: number;
  /** Five each: where every arc is, and how it's lit. */
  place: Float32Array; bend: Float32Array; state: Float32Array; vibration: Float32Array;
  pointers: Float32Array; waves: Float32Array;
  pivot: number[]; tilt: number[]; swing: number[];
};

export type Renderer = {
  restore: () => void;
  destroy: () => void;
  setWords: (dots: Float32Array) => void;
  draw: (frame: Frame) => void;
};

const buildParticles = (count: number) => {
  const data = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const kind = Math.random();
    const distance = kind < 0.72 ? 0.86 + Math.random() * 0.14 : kind < 0.95 ? Math.sqrt(Math.random()) * 0.86 : 1.05 + Math.random() ** 3 * 1.5;
    const strand = kind < 0.6 ? Math.floor(Math.random() * 26) / 26 + Math.random() * 0.012 : Math.random();
    data.set([Math.random(), strand, distance, Math.random(), i % 5, Math.random(), Math.random(), Math.random()], i * 8);
  }
  return data;
};

export const createGlRenderer = (canvas: HTMLCanvasElement, count: number): Renderer | null => {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
  if (!gl) return null;

  let program: Program;
  let particles: WebGLVertexArrayObject;
  let textProgram: Program;
  let text: { array: WebGLVertexArrayObject; buffer: WebGLBuffer };
  let words = new Float32Array(0);
  let darkroom: Darkroom | null;
  const init = () => {
    program = link(gl, VERTEX, FRAGMENT);
    particles = gl.createVertexArray();
    gl.bindVertexArray(particles);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, buildParticles(count), gl.STATIC_DRAW);
    [0, 1].forEach(index => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 32, index * 16);
    });
    textProgram = link(gl, TEXT_VERTEX, FRAGMENT);
    text = { array: gl.createVertexArray(), buffer: gl.createBuffer() };
    gl.bindVertexArray(text.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, text.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, words, gl.DYNAMIC_DRAW);
    [0, 1].forEach(index => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 32, index * 16);
    });
    try {
      darkroom = createDarkroom(gl);
    } catch (error) {
      console.warn("Landing page is drawing without its glow:", error);
      darkroom = null;
    }
  };
  init();

  return {
    restore: init,
    destroy: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
    setWords(dots) {
      words = new Float32Array(dots);
      gl.bindBuffer(gl.ARRAY_BUFFER, text.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, words, gl.DYNAMIC_DRAW);
    },
    draw(frame) {
      if (gl.isContextLost()) return;
      const { width, height, dpr, ground } = frame;
      if (darkroom) {
        darkroom.expose(canvas.width, canvas.height);
      } else {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(ground[0], ground[1], ground[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }

      program.use();
      gl.bindVertexArray(particles);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // light adds up
      const f1 = (name: string, value: number) => gl.uniform1f(program.at(name), value);
      const v4 = (name: string, value: Float32Array) => gl.uniform4fv(program.at(name), value);
      gl.uniform2f(program.at("uView"), width, height);
      f1("uDpr", dpr);
      f1("uTime", frame.time);
      f1("uFlow", frame.flow);
      f1("uIntro", frame.intro);
      f1("uSeen", frame.seen);
      f1("uGrain", frame.grain);
      v4("uPlace", frame.place);
      gl.uniform2fv(program.at("uBend"), frame.bend);
      gl.uniform2fv(program.at("uPivot"), frame.pivot);
      gl.uniform2fv(program.at("uTilt"), frame.tilt);
      v4("uState", frame.state);
      gl.uniform2fv(program.at("uVib"), frame.vibration);
      v4("uPtr", frame.pointers);
      v4("uWave", frame.waves);
      gl.drawArrays(gl.POINTS, 0, Math.floor(count * frame.share));

      if (frame.intro < 1 && words.length) {
        textProgram.use();
        gl.bindVertexArray(text.array);
        gl.uniform2f(textProgram.at("uView"), width, height);
        gl.uniform2fv(textProgram.at("uSwing"), frame.swing);
        const t1 = (name: string, value: number) => gl.uniform1f(textProgram.at(name), value);
        t1("uDpr", dpr);
        t1("uTime", frame.time);
        t1("uIntro", frame.intro);
        t1("uSeen", frame.seen);
        t1("uShift", frame.shift);
        gl.drawArrays(gl.POINTS, 0, words.length / 8);
      }

      darkroom?.develop(frame);
    }
  };
};

/** Without WebGL2 the ring is drawn as plain strokes. */
export const createFlatRenderer = (canvas: HTMLCanvasElement): Renderer => {
  const ctx = canvas.getContext("2d")!;
  const colour = (rgb: Rgb, alpha: number) => `rgb(${rgb.map(v => Math.round(v * 255)).join(' ')} / ${alpha})`;
  return {
    restore: () => {},
    destroy: () => {},
    setWords: () => {},
    draw({ width, height, dpr, ground, place, bend, state }) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = colour(ground, 1);
      ctx.fillRect(0, 0, width, height);
      ctx.lineCap = "round";
      FIVE.forEach(i => {
        const [x, y, L, r] = place.subarray(i * 4, i * 4 + 4);
        const [phi, k] = bend.subarray(i * 2, i * 2 + 2);
        const [lit, elapsed, level, gone] = state.subarray(i * 4, i * 4 + 4);
        const at = (s: number): [number, number] => {
          const px = Math.sin(k * s) / k;
          const py = (1 - Math.cos(k * s)) / k;
          return [x + px * Math.cos(phi) - py * Math.sin(phi), y + px * Math.sin(phi) + py * Math.cos(phi)];
        };
        const stroke = (a: number, b: number, rgb: Rgb, alpha: number) => {
          ctx.strokeStyle = colour(rgb, alpha * (1 - gone * 0.85));
          ctx.lineWidth = Math.max(1, r * 2);
          ctx.beginPath();
          for (let n = 0; n <= 24; n++) ctx.lineTo(...at(mix(a, b, n / 24)));
          ctx.stroke();
        };
        stroke(-L, L, [0.957, 0.922, 0.855], 0.55 * level);
        if (lit > 0.05) stroke(-L, mix(-L, L, elapsed), [0.118, 0.561, 0.882], lit);
      });
    }
  };
};
