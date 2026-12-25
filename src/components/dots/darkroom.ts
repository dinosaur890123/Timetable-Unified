// Shared by everything drawn in dots on the dark ground.

type GL = WebGL2RenderingContext;

export type Rgb = readonly [number, number, number];
export type Program = { use: () => void; at: (name: string) => WebGLUniformLocation | null };
export type Light = { bloom: number; trail: number; keep: number };
export type Darkroom = {
  expose: (width: number, height: number) => void;
  develop: (frame: { ground: Rgb; time: number; light: Light }) => void;
};
type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number; complete: boolean };

// ---------------------------------------------------------------------------------------------------------------
// The finish. The particles are light in a high-range buffer; these spread it into a glow and develop the picture.
// ---------------------------------------------------------------------------------------------------------------

const FULLSCREEN = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uTexel;
out vec4 outCol;
`;

/** A long exposure: whatever was bright lingers and fades. */
const HISTORY = `${HEAD}
uniform sampler2D uTex0, uTex1;
uniform float uKeep;
void main() {
  vec3 now = (texture(uTex0, vUv + uTexel * vec2(-.5, -.5)).rgb + texture(uTex0, vUv + uTexel * vec2(.5, -.5)).rgb
  + texture(uTex0, vUv + uTexel * vec2(-.5, .5)).rgb + texture(uTex0, vUv + uTexel * vec2(.5, .5)).rgb) * .25;
  outCol = vec4(max(min(now, vec3(24.)), texture(uTex1, vUv).rgb * uKeep), 1.);
}`;

const BLOOM_DOWN = `${HEAD}
uniform sampler2D uTex0;
void main() {
  vec3 c = texture(uTex0, vUv).rgb * 4.;
  c += texture(uTex0, vUv + uTexel * vec2(-1., -1.)).rgb + texture(uTex0, vUv + uTexel * vec2(1., -1.)).rgb;
  c += texture(uTex0, vUv + uTexel * vec2(-1., 1.)).rgb + texture(uTex0, vUv + uTexel * vec2(1., 1.)).rgb;
  outCol = vec4(c * .125, 1.);
}`;

const BLOOM_UP = `${HEAD}
uniform sampler2D uTex0;
void main() {
  vec3 c = texture(uTex0, vUv).rgb * 4.;
  for (int i = -1; i <= 1; i += 2) {
  c += texture(uTex0, vUv + uTexel * vec2(i, 0)).rgb * 2. + texture(uTex0, vUv + uTexel * vec2(0, i)).rgb * 2.;
  c += texture(uTex0, vUv + uTexel * vec2(i, i)).rgb + texture(uTex0, vUv + uTexel * vec2(i, -i)).rgb;
  }
  outCol = vec4(c * .0625, 1.);
}`;

const COMPOSITE = `${HEAD}
uniform sampler2D uTex0, uTex1, uTex2;
uniform vec3 uGround;
uniform float uTime, uBloom, uTrail;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec3 light = texture(uTex0, vUv).rgb;
  if (uTrail > 0.) light += texture(uTex2, vUv).rgb * uTrail;
  if (uBloom > 0.) light += texture(uTex1, vUv).rgb * uBloom;

  // Film rolls off highlights instead of clipping them. The grain hides banding in the dark.
  vec3 colour = uGround + 1. - exp(-light * 1.25);
  colour += (hash(gl_FragCoord.xy + uTime * 61.) - .5) * (1.6 / 255.);
  outCol = vec4(colour, 1.);
}`;

const compile = (gl: GL, type: number, source: string) => {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getShaderInfoLog(shader) || "Shader failed to compile");
  }
  return shader;
};

export const link = (gl: GL, vertex: string, fragment: string): Program => {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program) || "Program failed to link");
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name) ?? null;
    }
  };
};

const BLOOM_LEVELS = 5;

/**
 * The finish: the particles are drawn as light into a high-range buffer, that light is spread into a soft glow, and the
 * two are developed together like film. Returns null where the device can't render to such a buffer.
 */
export const createDarkroom = (gl: GL): Darkroom | null => {
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;

  const target = (width: number, height: number): Target => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture, buffer, width, height, complete };
  };
  const discard = ({ texture, buffer }: Target) => { gl.deleteTexture(texture); gl.deleteFramebuffer(buffer); };

  const probe = target(4, 4);
  discard(probe);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!probe.complete) return null;

  const history = link(gl, FULLSCREEN, HISTORY);
  const down = link(gl, FULLSCREEN, BLOOM_DOWN);
  const up = link(gl, FULLSCREEN, BLOOM_UP);
  const composite = link(gl, FULLSCREEN, COMPOSITE);
  const nothing = gl.createVertexArray();
  let size = "";
  let scene: Target;
  let trails: Target[] = [];
  let levels: Target[] = [];

  const resize = (width: number, height: number) => {
    if (size === `${width}x${height}`) return;
    size = `${width}x${height}`;
    [scene, ...trails, ...levels].filter(Boolean).forEach(discard);
    const half = (n: number, steps: number) => Math.max(1, Math.round(n / 2 ** steps));
    scene = target(width, height);
    trails = [0, 1].map(() => target(half(width, 1), half(height, 1)));
    levels = Array.from({ length: BLOOM_LEVELS }, (_, i) => target(half(width, i + 2), half(height, i + 2)));
  };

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
    expose(width, height) {
      resize(width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.buffer);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    develop({ ground, time, light }) {
      gl.bindVertexArray(nothing);
      gl.disable(gl.BLEND);
      const glowing = light.bloom > 0;
      if (glowing) {
        trails.reverse();
        pass(history, trails[0], scene, trails[1]);
        gl.uniform1f(history.at("uKeep"), light.keep);
        paint();
        levels.forEach((level, i) => {
          pass(down, level, i ? levels[i - 1] : trails[0]);
          paint();
        });
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
          pass(up, levels[i - 1], levels[i]);
          paint();
        }
        gl.disable(gl.BLEND);
      }
      pass(composite, null, scene, levels[0], trails[0]);
      gl.uniform3fv(composite.at("uGround"), ground);
      gl.uniform1f(composite.at("uTime"), time % 10);
      gl.uniform1f(composite.at("uBloom"), glowing ? light.bloom : 0);
      gl.uniform1f(composite.at("uTrail"), glowing ? light.trail : 0);
      paint();
    }
  };
};
