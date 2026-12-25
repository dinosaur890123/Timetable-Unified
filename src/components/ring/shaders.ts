/**
 * Every grain belongs to one of five tubes, the arcs of the ring. A tube is a centre, a length, a thickness, a rotation and a
 * curvature. Ported from the landing page's ring and Synchron's ambient mode, with the honeycomb added.
 */
export const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a; // along the tube, around it, distance from its axis, stagger
layout(location = 1) in vec4 b; // which tube, then three randoms

uniform vec2 uView;
uniform float uDpr, uTime, uFlow, uGather, uInk, uBreath, uFairyOn, uHoney, uCell;
uniform vec4 uArc0[5];  // x, y, half length, radius
uniform vec2 uArc1[5];  // rotation, curvature
uniform vec2 uHum[5];
uniform vec4 uPivot;    // x, y, then tilt
uniform vec4 uPose;     // grain size, share of grains used, strength, how far away the eye is
uniform vec4 uState[5]; // lit, elapsed, level, looseness
uniform vec4 uPtr;      // x, y, strength, radius
uniform vec4 uWave[3];  // x, y, age, strength
uniform vec3 uNeutral, uLit, uLitHigh, uWarm, uFairy[3];

out vec3 vCol;
out float vA;
out float vSoft;

const float PI = 3.14159265;

vec3 wander(float t) {
  return vec3(
    sin(t * .31 + b.y * 6.3) + sin(t * .17 + b.z * 11.),
    sin(t * .27 + b.z * 6.3) + sin(t * .19 + b.w * 13.),
    sin(t * .23 + b.w * 6.3) + sin(t * .13 + b.y * 9.)
  ) * .5;
}

void main() {
  int tube = int(b.x);
  vec4 st = uState[tube];
  float u = fract(a.x + uFlow * (.3 + .7 * b.y));
  vec4 P = uArc0[tube];
  vec2 Q = uArc1[tube];

  float live = smoothstep(.6, 1., st.x);
  float r = P.w * (1. + uBreath * (.014 + .05 * live));
  float L = P.z, whole = L + r;
  float s = (u * 2. - 1.) * whole;
  float over = max(abs(s) - L, 0.) / max(r, .001);
  float rr = r * sqrt(max(0., 1. - over * over));
  float v = a.y * 2. * PI + u * PI * 2. + uTime * .05;
  float hum = uHum[tube].x * sin(PI * u) + uHum[tube].y * sin(3. * PI * u);

  float k = Q.y, ks = k * s;
  vec2 mid = vec2(sin(ks) / k, 2. * sin(ks * .5) * sin(ks * .5) / k);
  vec2 n = vec2(-sin(ks), cos(ks));
  float cr = cos(Q.x), sr = sin(Q.x);
  mat2 turn = mat2(cr, sr, -sr, cr);
  vec3 pos = vec3(P.xy + turn * (mid + n * (rr * cos(v) * a.z + hum)), rr * sin(v) * a.z);
  vec3 normal = vec3(turn * n * cos(v), sin(v));

  // Hive: each grain walks to the nearest wall of a honeycomb and the tube lies down flat.
  float honey = clamp(uHoney * 1.7 - b.y * .7, 0., 1.);
  honey = honey * honey * (3. - 2. * honey);
  if (honey > 0.) {
    vec2 p = pos.xy - uPivot.xy;
    vec2 cell = vec2(1., 1.7320508) * 2. * uCell;
    vec2 one = mod(p, cell) - cell * .5, two = mod(p - cell * .5, cell) - cell * .5;
    vec2 g = dot(one, one) < dot(two, two) ? one : two;
    float d = max(abs(g.x), max(abs(dot(g, vec2(.5, .8660254))), abs(dot(g, vec2(.5, -.8660254)))));
    float wall = uCell / max(d, uCell * .02);
    // Most make the walls, and a few stay inside to be the honey.
    float keep = step(.14, fract(b.z * 9.7 + b.y));
    pos.xy += g * (mix(1., wall * (.955 + .09 * (b.w - .5)), keep) - 1.) * honey;
    pos.z *= 1. - honey * .8;
  }

  // Breaks, free periods and holidays: the grains drift out of line and wander.
  float loose = st.w * (1. - honey);
  float far = .35 + 3.4 * b.z * b.z * b.z;
  pos += (vec3(b.y, b.w, fract(b.y * 7.7 + b.z)) - .5) * 2.6 * r * far * loose + wander(uTime) * r * .7 * loose;

  vec3 q = pos - vec3(uPivot.xy, 0.);

  // The first time it's opened each day, the grains wind in and settle into place, clockwise.
  float away = 0., land = 0.;
  if (uGather < 1.) {
    float raw = uGather * 1.75 - b.x * .1 - a.w * .22;
    float in1 = clamp(raw, 0., 1.);
    in1 = in1 * in1 * in1 * (in1 * (in1 * 6. - 15.) + 10.);
    away = 1. - in1;
    float ca = cos(-away * 1.9), sa = sin(-away * 1.9);
    q.xy = mat2(ca, sa, -sa, ca) * q.xy * (1. - away * (.35 - .75 * b.z));
    q.z += (b.w - .5) * 620. * away;
    land = smoothstep(.7, 1., raw) * exp(-max(raw - 1., 0.) * 7.);
  }

  float cx = cos(uPivot.z), sx = sin(uPivot.z), cy = cos(uPivot.w), sy = sin(uPivot.w);
  q = vec3(q.x, cx * q.y - sx * q.z, sx * q.y + cx * q.z);
  q = vec3(cy * q.x + sy * q.z, q.y, -sy * q.x + cy * q.z);
  pos = q + vec3(uPivot.xy, 0.);

  float hot = 0.;
  for (int i = 0; i < 3; i++) {
    vec4 wv = uWave[i];
    if (wv.w <= 0.) continue;
    vec2 d = pos.xy - wv.xy;
    float dist = length(d) + .001;
    float e = (dist - wv.z * 420.) / 60.;
    e = exp(-e * e) * exp(-wv.z * 1.1) * wv.w;
    pos.xy += d / dist * e * (8. + 16. * b.z);
    hot += e;
  }
  if (uPtr.z > .001) {
    vec2 d = pos.xy - uPtr.xy;
    float dist = length(d) + .001;
    float f = exp(-dist * dist / (uPtr.w * uPtr.w)) * uPtr.z;
    pos.xy += d / dist * f * uPtr.w * (.12 + .5 * b.z * b.z);
  }

  float persp = uPose.w / max(uPose.w * .25, uPose.w - pos.z);
  vec2 view = uPivot.xy + (pos.xy - uPivot.xy) * persp;
  gl_Position = vec4(view.x / uView.x * 2. - 1., 1. - view.y / uView.y * 2., 0., 1.);

  float lit = st.x * mix(.04, 1., 1. - smoothstep(st.y - .004, st.y + .014, u));
  float shade = .14 + .86 * max(0., dot(normal, normalize(vec3(-.42, -.62, .66))));
  shade = mix(shade, .62, honey);
  float rim = pow(1. - abs(normal.z), 3.) * smoothstep(-.2, .9, -normal.y) * (1. - honey);
  float ends = smoothstep(0., .02, u) * smoothstep(1., .98, u);
  float used = 1. - smoothstep(uPose.y - .03, uPose.y, fract(b.y * 13.7 + b.w * 5.3));
  float near = clamp((persp - 1.5) * .8, 0., 1.);
  vSoft = near;

  // On dark the grains are light. On paper they're ink, and the shaded side is simply inkier.
  float dark = (.16 + shade + .6 * rim) * mix(.58 * st.z, 1.9, lit * lit) * (1. + hot * .7 + land * .9);
  float ink = mix((.2 + .62 * (1. - shade)) * st.z, .72 + .28 * (1. - shade), lit * lit) * (1. + hot * .3);
  vCol = mix(uNeutral, mix(uLit, uLitHigh, shade * shade * .75), smoothstep(0., .4, lit));
  vCol = mix(vCol, uWarm, honey * .85);
  vA = mix(dark, min(ink, .95), uInk) * ends * used * uPose.z * mix(1., mix(.6, .86, uInk), loose) * (1. - away * .5) * (1. + honey * .55);
  float size = (1.05 + 1.35 * b.w * b.w) * uPose.x * persp;

  // One in a few hundred is a fairy light, in season. Each keeps its own slow time.
  float pick = fract(b.z * 17.3 + a.w * 3.1);
  if (uFairyOn > .001 && pick < .0036) {
    float glow = .5 + .5 * sin(uTime * (.5 + .7 * b.y) + b.w * 40.);
    vCol = uFairy[int(pick * 1000.) % 3];
    vA = mix(vA, mix(mix(.5, 3.2, glow * glow), .55 + .4 * glow, uInk) * step(.01, ends) * (1. - away), uFairyOn);
    size = mix(size, (4.2 + 2.4 * b.w) * uPose.x * persp, uFairyOn);
    vSoft = .25 * (1. - uInk);
  }

  vA /= mix(1., persp * persp * .7, near);
  gl_PointSize = vA < .004 ? 0. : clamp(size * uDpr * (1. + near), 1., 40.);
}`;

export const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vA;
in float vSoft;
uniform float uCover;
out vec4 outCol;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float al = mix(smoothstep(1., .45, d), pow(max(0., 1. - d), 2.), vSoft) * vA;
  outCol = vec4(vCol * al, al * uCover);
}`;

// ---------------------------------------------------------------------------------------------------------------------
// The finish. On dark, the grains are light in a high-range buffer that's spread into a soft glow and developed like film.
// The result is laid over the page as it is, so the page keeps its own colour underneath.
// ---------------------------------------------------------------------------------------------------------------------

export const FULLSCREEN = `#version 300 es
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

export const GLOW_DOWN = `${HEAD}
uniform sampler2D uTex0;
void main() {
  vec3 c = texture(uTex0, vUv).rgb * 4.;
  c += texture(uTex0, vUv + uTexel * vec2(-1., -1.)).rgb + texture(uTex0, vUv + uTexel * vec2(1., -1.)).rgb;
  c += texture(uTex0, vUv + uTexel * vec2(-1., 1.)).rgb + texture(uTex0, vUv + uTexel * vec2(1., 1.)).rgb;
  outCol = vec4(min(c * .125, vec3(24.)), 1.);
}`;

export const GLOW_UP = `${HEAD}
uniform sampler2D uTex0;
void main() {
  vec3 c = texture(uTex0, vUv).rgb * 4.;
  for (int i = -1; i <= 1; i += 2) {
    c += texture(uTex0, vUv + uTexel * vec2(i, 0)).rgb * 2. + texture(uTex0, vUv + uTexel * vec2(0, i)).rgb * 2.;
    c += texture(uTex0, vUv + uTexel * vec2(i, i)).rgb + texture(uTex0, vUv + uTexel * vec2(i, -i)).rgb;
  }
  outCol = vec4(c * .0625, 1.);
}`;

export const DEVELOP = `${HEAD}
uniform sampler2D uTex0, uTex1;
uniform float uInk, uGlow, uTime;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec4 sharp = texture(uTex0, vUv);
  vec3 light = sharp.rgb;
  // The glow fades out before the edge of the canvas, so there's never a line where it stops.
  vec2 edge = smoothstep(vec2(0.), vec2(.09), vUv) * smoothstep(vec2(0.), vec2(.09), 1. - vUv);
  if (uGlow > 0.) light += texture(uTex1, vUv).rgb * uGlow * edge.x * edge.y;
  vec3 developed = 1. - exp(-light * 1.25);
  // A little noise, only where there's light, stops the glow from banding.
  developed = max(vec3(0.), developed + (hash(gl_FragCoord.xy + uTime * 61.) - .5) * (2. / 255.) * step(.002, developed.g));
  vec3 colour = mix(developed, sharp.rgb, uInk);
  outCol = vec4(colour, mix(max(max(developed.r, developed.g), developed.b), sharp.a, uInk));
}`;
