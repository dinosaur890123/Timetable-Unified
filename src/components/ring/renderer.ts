import { DEVELOP, FRAGMENT, FULLSCREEN, GLOW_DOWN, GLOW_UP, VERTEX } from "./shaders";

export type Rgb = [number, number, number];
export type Frame = {
  width: number; height: number; dpr: number;
  time: number; flow: number; gather: number; breath: number; honey: number; cell: number;
  /** 0 on dark, 1 on paper. */
  ink: number;
  fairy: number;
  /** How many of the grains to draw. */
  share: number;
  glow: number;
  arc0: Float32Array; arc1: Float32Array; hum: Float32Array; pivot: Float32Array; pose: Float32Array;
  state: Float32Array; pointer: Float32Array; waves: Float32Array;
  colours: { neutral: Rgb; lit: Rgb; litHigh: Rgb; warm: Rgb; fairy: Float32Array };
};
export type Renderer = { draw: (frame: Frame) => void; restore: () => void; destroy: () => void };

const GLOW_LEVELS = 4;

const link = (gl: WebGL2RenderingContext, vertex: string, fragment: string) => {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("No shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed to compile");
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? "Program failed to link");
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at: (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    },
  };
};
type Program = ReturnType<typeof link>;

const buildGrains = (count: number) => {
  const data = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const kind = Math.random();
    // Most grains sit on the skin of the tube, some fill it, and a few have strayed.
    const distance = kind < 0.72 ? 0.86 + Math.random() * 0.14 : kind < 0.955 ? Math.sqrt(Math.random()) * 0.86 : 1.05 + Math.random() ** 3 * 1.3;
    data.set([Math.random(), Math.random(), distance, Math.random(), i % 5, Math.random(), Math.random(), Math.random()], i * 8);
  }
  return data;
};

type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number };

/** Returns null where the device can't draw into a high-range buffer. The grains still work, without their glow. */
const createDarkroom = (gl: WebGL2RenderingContext) => {
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;

  const target = (width: number, height: number): Target => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer, width, height };
  };
  const discard = ({ texture, buffer }: Target) => { gl.deleteTexture(texture); gl.deleteFramebuffer(buffer); };

  const probe = target(4, 4);
  const works = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  discard(probe);
  if (!works) return null;

  const down = link(gl, FULLSCREEN, GLOW_DOWN);
  const up = link(gl, FULLSCREEN, GLOW_UP);
  const develop = link(gl, FULLSCREEN, DEVELOP);
  const nothing = gl.createVertexArray();
  let size = "";
  let scene: Target | null = null;
  let levels: Target[] = [];

  const pass = (program: Program, to: Target | null, ...textures: Target[]) => {
    program.use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.buffer ?? null);
    gl.viewport(0, 0, to?.width ?? gl.drawingBufferWidth, to?.height ?? gl.drawingBufferHeight);
    textures.forEach((from, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, from.texture);
      gl.uniform1i(program.at(`uTex${unit}`), unit);
    });
    gl.uniform2f(program.at("uTexel"), 1 / textures[0].width, 1 / textures[0].height);
  };
  const paint = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  return {
    expose: (width: number, height: number) => {
      if (size !== `${width}x${height}` || !scene) {
        size = `${width}x${height}`;
        [scene, ...levels].forEach((t) => t && discard(t));
        const part = (n: number, steps: number) => Math.max(1, Math.round(n / 2 ** steps));
        scene = target(width, height);
        levels = Array.from({ length: GLOW_LEVELS }, (_, i) => target(part(width, i + 1), part(height, i + 1)));
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.buffer);
      gl.viewport(0, 0, width, height);
    },
    develop: ({ ink, time, glow }: Frame) => {
      if (!scene) return;
      gl.bindVertexArray(nothing);
      gl.disable(gl.BLEND);
      const glowing = glow > 0 && ink < 1;
      if (glowing) {
        levels.forEach((level, i) => { pass(down, level, i ? levels[i - 1] : scene!); paint(); });
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = GLOW_LEVELS - 1; i > 0; i--) { pass(up, levels[i - 1], levels[i]); paint(); }
        gl.disable(gl.BLEND);
      }
      pass(develop, null, scene, levels[0]);
      gl.uniform1f(develop.at("uInk"), ink);
      gl.uniform1f(develop.at("uTime"), time % 10);
      gl.uniform1f(develop.at("uGlow"), glowing ? glow * (1 - ink) : 0);
      paint();
    },
  };
};

/** Null when there's no WebGL2, or only a slow software one. */
export const createRenderer = (canvas: HTMLCanvasElement, count: number): Renderer | null => {
  const gl = canvas.getContext("webgl2", {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;

  let program: Program;
  let grains: WebGLVertexArrayObject;
  let darkroom: ReturnType<typeof createDarkroom>;
  const init = () => {
    program = link(gl, VERTEX, FRAGMENT);
    grains = gl.createVertexArray();
    gl.bindVertexArray(grains);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, buildGrains(count), gl.STATIC_DRAW);
    for (const index of [0, 1]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 32, index * 16);
    }
    darkroom = createDarkroom(gl);
  };
  init();

  return {
    restore: init,
    destroy: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
    draw: (frame) => {
      if (gl.isContextLost()) return;
      if (darkroom) darkroom.expose(canvas.width, canvas.height);
      else gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      program.use();
      gl.bindVertexArray(grains);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const f1 = (name: string, value: number) => gl.uniform1f(program.at(name), value);
      const v2 = (name: string, value: Float32Array | number[]) => gl.uniform2fv(program.at(name), value);
      const v3 = (name: string, value: Float32Array | number[]) => gl.uniform3fv(program.at(name), value);
      const v4 = (name: string, value: Float32Array) => gl.uniform4fv(program.at(name), value);
      v2("uView", [frame.width, frame.height]);
      f1("uDpr", frame.dpr); f1("uTime", frame.time); f1("uFlow", frame.flow); f1("uGather", frame.gather); f1("uInk", frame.ink);
      // Light adds up on a dark ground and ink covers on paper. One blend function does both.
      f1("uCover", darkroom ? frame.ink : 1);
      f1("uBreath", frame.breath); f1("uHoney", frame.honey); f1("uCell", frame.cell); f1("uFairyOn", frame.fairy);
      v4("uArc0", frame.arc0); v2("uArc1", frame.arc1); v2("uHum", frame.hum); v4("uPivot", frame.pivot); v4("uPose", frame.pose);
      v4("uState", frame.state); v4("uPtr", frame.pointer); v4("uWave", frame.waves);
      v3("uNeutral", frame.colours.neutral); v3("uLit", frame.colours.lit); v3("uLitHigh", frame.colours.litHigh); v3("uWarm", frame.colours.warm); v3("uFairy", frame.colours.fairy);
      gl.drawArrays(gl.POINTS, 0, Math.floor(count * frame.share));
      darkroom?.develop(frame);
    },
  };
};
