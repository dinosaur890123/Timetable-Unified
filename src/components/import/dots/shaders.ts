/**
 * The picture is cut into small tiles, and each one is drawn from the same few numbers whatever it's doing. As a tile it shows its own
 * piece of the picture, edge to edge with its neighbours, so all of them together are the picture. As it comes away it shrinks to a
 * round dot of its own average colour. At the end it grows into a tile again, a piece of a class on the grid.
 */
export const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;   // -1 to 1
layout(location = 1) in vec4 toPlace;  // where it's going: middle, then half its size there
layout(location = 2) in vec4 toBlock;  // the class it becomes part of: x, y, width, height
layout(location = 3) in vec4 toColour; // that class's colour, then how long it waits. Less than 0 if it isn't needed
layout(location = 4) in vec2 cell;     // which piece of the picture it is, across and down

uniform vec2 uView;       // the window
uniform vec4 uStage;      // the picture: x, y, width, height
uniform vec2 uTiles;      // how many across and down
uniform float uTime, uLoose, uLens, uLensOn, uLand, uLod, uDpr;
uniform vec3 uGround, uBehind; // the page, and whatever most of the picture is
uniform sampler2D uPicture;

out vec2 vAt;             // from the middle of the tile
out vec2 vWorld;
out vec2 vPicture;        // where this is in the picture
flat out vec2 vHalf;
flat out float vRound;    // 0 is a tile, 1 is a dot
flat out vec4 vColour;    // and how much of it is colour rather than picture
flat out float vAlpha;
flat out vec4 vBlock;
flat out float vInBlock;

float random(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float ease(float t) { return t < .5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) * .5; }

void main() {
  vec2 part = (cell + .5) / uTiles;
  float r = random(cell), r2 = random(cell + 71.3);
  vec2 tile = uStage.zw / uTiles;
  vec2 from = uStage.xy + part * uStage.zw;
  vec3 own = textureLod(uPicture, part, uLod).rgb;

  // It lets go from the left, not all at once. Where the lens passes, the picture comes back.
  float loose = clamp(uLoose * 1.7 - part.x * .45 - r * .25, 0., 1.);
  loose = loose * loose * (3. - 2. * loose);
  float across = (part.x - uLens) / .085;
  loose *= 1. - exp(-across * across) * uLensOn;

  // What stands out is a big dot. The page's own colour, and the empty part of the picture, are only pinpricks.
  float stands = clamp(min(length(own - uGround), length(own - uBehind)) * 1.6, 0., 1.);
  float dotSize = mix(.2, .8, sqrt(stands));
  vec2 middle = from + vec2(sin(uTime * .9 + r * 6.3 + part.y * 5.), cos(uTime * .7 + r2 * 6.3 + part.x * 4.)) * tile * .16 * loose;
  vec2 halfSize = tile * .5 * mix(1., dotSize, loose);
  float round = loose;
  vec4 colour = vec4(own, loose);
  float alpha = 1.;
  vec4 block = vec4(uStage);
  float inBlock = 1. - smoothstep(0., .35, loose);

  if (uLand > 0.) {
    if (toColour.a < 0.) {
      // Nothing for it to become.
      float gone = smoothstep(0., 1., clamp((uLand - r * .08) / .3, 0., 1.));
      alpha *= 1. - gone;
      halfSize *= 1. - gone * .6;
    } else {
      // Several can come out of one, so what sets each apart is where it's going.
      float own1 = random(toPlace.xy), own2 = random(toPlace.yx + 17.);
      float t = clamp((uLand - toColour.a - own1 * .07) / .56, 0., 1.);
      float e = ease(t);
      vec2 way = toPlace.xy - from;
      vec2 side = vec2(-way.y, way.x) * .11;
      middle = mix(middle, toPlace.xy, e) + side * sin(e * 3.14159) * (own2 - .3);
      float flat_ = smoothstep(.72, 1., t);
      vec2 flying = mix(halfSize, vec2(min(toPlace.z, toPlace.w) * .84), smoothstep(0., .6, t));
      halfSize = mix(flying, toPlace.zw, flat_);
      round = mix(max(round, smoothstep(0., .25, t)), 0., flat_);
      colour = vec4(mix(own, toColour.rgb, smoothstep(.3, .96, t)), max(loose, smoothstep(0., .2, t)));
      if (t > .5) { block = toBlock; inBlock = smoothstep(.9, 1., t); }
      else inBlock *= 1. - smoothstep(0., .15, t);
    }
  }

  // A dot needs a little room around it for a soft edge. A tile must not have any, or the seams would show.
  float room = min(1., round * 20.) / uDpr;
  vec2 reach = halfSize + room;
  vAt = corner * reach;
  vWorld = middle + vAt;
  vPicture = (from + vAt - uStage.xy) / uStage.zw;
  vHalf = halfSize;
  vRound = round;
  vColour = colour;
  vAlpha = alpha;
  vBlock = block;
  vInBlock = inBlock;
  gl_Position = alpha <= .003 ? vec4(2., 2., 0., 1.) : vec4(vWorld.x / uView.x * 2. - 1., 1. - vWorld.y / uView.y * 2., 0., 1.);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt, vWorld, vPicture;
flat in vec2 vHalf;
flat in float vRound, vAlpha, vInBlock;
flat in vec4 vColour, vBlock;
uniform sampler2D uPicture;
uniform float uDpr, uCornerFrom, uCornerTo, uLand;
out vec4 outColour;

float outside(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
}
void main() {
  float radius = min(vHalf.x, vHalf.y) * vRound;
  float soft = clamp(.5 - outside(vAt, vHalf, radius) * uDpr, 0., 1.);
  float cover = mix(1., soft, min(1., vRound * 20.));
  if (vInBlock > 0.) {
    vec2 halfBlock = vBlock.zw * .5;
    float inside = clamp(.5 - outside(vWorld - vBlock.xy - halfBlock, halfBlock, uLand > 0. ? min(uCornerTo, halfBlock.y * .45) : uCornerFrom) * uDpr, 0., 1.);
    cover *= mix(1., inside, vInBlock);
  }
  vec3 colour = mix(texture(uPicture, clamp(vPicture, 0., 1.)).rgb, vColour.rgb, vColour.a);
  float alpha = cover * vAlpha;
  outColour = vec4(colour * alpha, alpha);
}`;
