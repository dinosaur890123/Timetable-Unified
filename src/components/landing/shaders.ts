// Every particle belongs to one of five capsules, the arcs of the ring. A capsule is a tube with a centre, a length, a
// thickness, a rotation and a curvature.

export const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a; // along the tube, around it, distance from its axis, stagger
layout(location = 1) in vec4 b; // capsule, then three randoms

uniform vec2 uView;
uniform float uDpr, uTime, uFlow, uIntro, uSeen, uGrain;
uniform vec4 uPlace[5];   // x, y, half length, radius
uniform vec2 uBend[5];    // rotation, curvature
uniform vec2 uPivot;
uniform vec2 uTilt;
uniform vec4 uState[5];   // lit, elapsed, brightness, scatter
uniform vec2 uVib[5];
uniform vec4 uPtr[3];     // x, y, strength, radius
uniform vec4 uWave[4];    // x, y, age, strength

out vec3 vCol;
out float vA;
out float vSoft;

const float PI = 3.14159265;
const vec3 CREAM = vec3(.957, .922, .855);
const vec3 BLUE = vec3(.118, .561, .882);

vec3 drift(vec3 p, float t) {
  return vec3(
    sin(p.y * .013 + t * .7 + b.y * 6.3) + sin(p.z * .021 - t * .5 + b.z * 4.),
    sin(p.x * .012 - t * .6 + b.z * 6.3) + sin(p.y * .019 + t * .8 + b.w * 4.),
    sin((p.x + p.y) * .009 + t * .9 + b.w * 6.3) * 1.6
  ) * .5;
}

void main() {
  int cap = int(b.x);
  float u = fract(a.x + uFlow * (.35 + .65 * b.y));

  vec4 P = uPlace[cap];
  vec2 Q = uBend[cap];
  vec4 st = uState[cap];

  // along the tube, with round ends
  float L = P.z, r = P.w, whole = L + r;
  float s = (u * 2. - 1.) * whole;
  float over = max(abs(s) - L, 0.) / max(r, .001);
  float rr = r * sqrt(max(0., 1. - over * over));
  float v = a.y * 2. * PI + u * PI * 3. + uTime * .12;
  float w = uVib[cap].x * sin(PI * u) + uVib[cap].y * sin(3. * PI * u);

  // bend it
  float k = Q.y, ks = k * s;
  vec2 mid = abs(k) < 1e-6 ? vec2(s, 0.) : vec2(sin(ks) / k, 2. * sin(ks * .5) * sin(ks * .5) / k);
  vec2 n = vec2(-sin(ks), cos(ks));
  vec2 flat2 = mid + n * (rr * cos(v) * a.z + w);
  float cr = cos(Q.x), sr = sin(Q.x);
  mat2 turn = mat2(cr, sr, -sr, cr);
  vec3 pos = vec3(P.xy + turn * flat2, rr * sin(v) * a.z);
  vec3 normal = vec3(turn * n * cos(v), sin(v));

  // a free period is loose
  float gone = clamp(st.w * 1.5 - b.y * .5, 0., 1.);
  gone = gone * gone * (3. - 2. * gone);
  pos += (vec3(b.z - .5, b.w - .5, b.y - .5) * 340. + drift(pos, uTime * .6) * 50.) * gone;

  vec3 q = pos - vec3(uPivot, 0.);

  // Assembling. The dots start spread over the whole screen, near and far, and wind in to their places, clockwise
  // round the day. Each one glows as it lands. They all turn the same way, so it reads as one movement.
  float in1 = 1., seen = 1., land = 0.;
  if (uIntro < 1.) {
    float raw = uIntro * 1.9 - (b.x + u) * .08 - a.w * .15;
    in1 = clamp(raw, 0., 1.);
    in1 = in1 * in1 * in1 * (in1 * (in1 * 6. - 15.) + 10.);
    float away = 1. - in1;
    float r0 = length(uView) * .66 * sqrt(fract(b.y * 7.31 + b.z)), a0 = fract(b.z * 5.17 + a.w) * 2. * PI;
    vec2 start = uView * .5 + r0 * vec2(cos(a0), sin(a0)) - uPivot;
    float turn = atan(start.y, start.x) - atan(q.y, q.x);
    turn -= 2. * PI * floor(turn / (2. * PI) + .5);
    float th = atan(q.y, q.x) + away * turn - away * away * 1.7;
    float rho = mix(length(q.xy), length(start), away);
    float deep = (b.w - .52) * 1250. + sin(start.x * .006 + uTime * 1.3) * 90.;
    q = vec3(cos(th) * rho, sin(th) * rho, mix(q.z, deep, away));
    seen = mix(1. - smoothstep(.3, .36, fract(b.y * 13.7)), 1., smoothstep(.45, .97, in1)) * uSeen;
    land = smoothstep(.62, 1., raw) * exp(-max(raw - 1., 0.) * 9.);
  }

  float cx = cos(uTilt.x), sx = sin(uTilt.x), cy = cos(uTilt.y), sy = sin(uTilt.y);
  q = vec3(q.x, cx * q.y - sx * q.z, sx * q.y + cx * q.z);
  q = vec3(cy * q.x + sy * q.z, q.y, -sy * q.x + cy * q.z);
  pos = q + vec3(uPivot, 0.);

  float hot = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 wv = uWave[i];
    if (wv.w <= 0.) continue;
    vec2 d = pos.xy - wv.xy;
    float dist = length(d) + .001;
    float e = (dist - wv.z * 760.) / 64.;
    e = exp(-e * e) * exp(-wv.z * 1.7) * wv.w;
    pos.xy += d / dist * e * (14. + 26. * b.z);
    pos.z += e * 90. * (b.w - .2);
    hot += e;
  }
  for (int i = 0; i < 3; i++) {
    vec4 pt = uPtr[i];
    if (pt.z <= .001) continue;
    vec2 d = pos.xy - pt.xy;
    float dist = length(d) + .001;
    float f = exp(-dist * dist / (pt.w * pt.w)) * pt.z;
    pos.xy += d / dist * f * pt.w * (.2 + .75 * b.z * b.z);
    pos.z += f * 130. * (b.w - .25);
    hot += f * .22;
  }

  float persp = 1100. / max(200., 1100. - pos.z);
  vec2 view = uView * .5 + (pos.xy - uView * .5) * persp;
  gl_Position = vec4(view.x / uView.x * 2. - 1., 1. - view.y / uView.y * 2., 0., 1.);

  float lit = st.x * mix(.34, 1., 1. - smoothstep(st.y - .004, st.y + .012, u));
  lit = clamp(lit, 0., 1.);

  float shade = .16 + .84 * max(0., dot(normal, normalize(vec3(-.42, -.62, .66))));
  float rim = pow(1. - abs(normal.z), 3.) * smoothstep(-.2, .9, -normal.y);
  float ends = smoothstep(0., .02, u) * smoothstep(1., .98, u);
  float halo = step(1.02, a.z);
  float fade = mix(1., .34, gone) * mix(1., .3, halo);

  // Anything that flies close to the eye goes soft and faint, like a lens.
  float near = clamp((persp - 1.5) * .8, 0., 1.);
  bool glow = b.w > .982;
  vSoft = glow ? 1. : near;
  float size = (1.05 + 1.35 * b.w * b.w) * mix(1.35, uGrain, in1) * persp;

  vec3 blue = mix(BLUE * .8, vec3(.42, .76, 1.), shade * shade * .75);
  vCol = mix(CREAM * st.z, blue, lit) + hot * vec3(.25, .27, .3);

  float dark = (.2 + 1.05 * shade + .7 * rim) * mix(.72, 1.1, lit) * (1. + hot * .8);
  dark = mix(.7, dark, smoothstep(.4, 1., in1)) * seen * (1. + .75 * land);
  vA = dark * ends * fade;
  if (glow) {
    size *= 13. + 9. * lit;
    vA *= .018 + .05 * lit;
  }
  vA /= mix(1., persp * persp * .7, near);
  gl_PointSize = clamp(size * uDpr * (1. + near), 1., 90.);
}`;

/** The same dots, landing as words. Each one glows, holds its place, then goes as the real text hardens over it. */
export const TEXT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a; // x, y, how far along the words, size
layout(location = 1) in vec4 b; // randoms
uniform vec2 uView, uSwing;
uniform float uDpr, uTime, uIntro, uSeen, uShift;
out vec3 vCol;
out float vA;
out float vSoft;

void main() {
  vec2 home = a.xy + vec2(0., uShift);
  float raw = uIntro * 2.1 - a.z * .4 - b.x * .12;
  float in1 = clamp(raw, 0., 1.);
  in1 = in1 * in1 * in1 * (in1 * (in1 * 6. - 15.) + 10.);
  float away = 1. - in1;

  float r0 = length(uView) * .66 * sqrt(b.y), a0 = b.z * 6.2832;
  vec2 path = (uView * .5 + r0 * vec2(cos(a0), sin(a0)) - home) * away;
  float turn = away * away * -1.15;
  path = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * path;
  vec3 q = vec3(home + path - uView * .5, ((b.w - .52) * 1250. + sin(home.x * .006 + uTime * 1.3) * 90.) * away);
  vec2 swing = uSwing * away;
  q = vec3(q.x, cos(swing.x) * q.y - sin(swing.x) * q.z, sin(swing.x) * q.y + cos(swing.x) * q.z);
  q = vec3(cos(swing.y) * q.x + sin(swing.y) * q.z, q.y, -sin(swing.y) * q.x + cos(swing.y) * q.z);

  float persp = 1100. / max(200., 1100. - q.z);
  vec2 view = uView * .5 + q.xy * persp;
  gl_Position = vec4(view.x / uView.x * 2. - 1., 1. - view.y / uView.y * 2., 0., 1.);

  float near = clamp((persp - 1.5) * .8, 0., 1.);
  float seen = mix(1. - smoothstep(.3, .36, fract(b.y * 13.7)), 1., smoothstep(.45, .97, in1)) * uSeen;
  float land = smoothstep(.62, 1., raw) * exp(-max(raw - 1., 0.) * 6.);
  vSoft = near;
  vCol = vec3(.957, .922, .855);
  vA = .62 * seen * (1. + 1.1 * land) * (1. - smoothstep(1.16, 1.5, raw)) / mix(1., persp * persp * .7, near);
  gl_PointSize = clamp(mix(1.35 + 1.3 * b.w * b.w, a.w + .5 * b.w, in1) * persp * uDpr * (1. + near), 1., 90.);
}`;

export const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vA;
in float vSoft;
out vec4 outCol;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float m = mix(smoothstep(1., .45, d), pow(max(0., 1. - d), 2.), vSoft);
  outCol = vec4(vCol * m * vA, 0.);
}`;
