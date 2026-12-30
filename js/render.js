/**
 * Draws the world with WebGL 2: the ground, everything that stands on it in the order of its feet, light, and fighting.
 * It only reads the game (S) and plays its events; nothing here may change a rule or S itself.
 *
 *   1. Shaders   2. Small paintings   3. The renderer: textures, ground, still things, actors, effects, light, pointing
 *
 * One cell is one unit. Every painting lives in one array of textures, so all sprites go to the card in a single call
 * and overlap in the right order. People and monsters are painted frame by frame, the first time a frame is needed.
 */
import { MAPS } from './data/maps.js';
import { ITEMS } from './data/items.js';
import { MONSTERS } from './data/monsters.js';
import { SKILLS } from './data/skills.js';
import { CLASSES } from './data/classes.js';
import { derive } from './rules/combat.js';
import { noRoom } from './world.js';
import { plantAt } from './rules/life.js';
import { actorsHere, alive, hour, inParty } from './state.js';
import { FLAT, SIGN_NAMES, objectKey, objectReach, paintIcon, paintMonster, paintObject, paintPerson, paintPortrait, paintRock, paintSign, paintTree, paintTuft, seeded } from './art.js';

const UNIT = 64;                       // units of the paintings in one cell
const CHUNK = 16, CHUNKS = 20;         // the ground is painted in squares of 16 cells; so many are kept
const FIELDS = 16, MAX_SPRITES = 9000, MAX_POOLS = 700, MAX_PARTS = 1400;
const MAX_PIXELS = 2560 * 1440, WIDEST = 46;   // never show more cells than this across
const [SPRITE, TREE, GLOW, INKED, SHADOW, RING, DISC, FLAME, SOLID, BEAM, BOLT] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/* ---------------------------------------------------------------- 1. Shaders */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp usampler2D;
`;

const NOISE = `
uniform int uOnce;   // always 1: Windows writes out every loop whose length it knows, and then takes half a minute to start
// Whole numbers, because the usual fract() trick leaves seams.
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334677u, 3812015801u);
  return float(((q.x ^ q.y) * 1597334677u) >> 8) / 16777216.0;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float cloud(vec2 p) { return noise(p) * 0.55 + noise(p * 2.07 + 7.1) * 0.28 + noise(p * 4.3 + 3.7) * 0.17; }
// Rounded stones: x how far from the joint, y a number for each stone.
vec2 stones(vec2 p) {
  vec2 cell = floor(p);
  float near = 9.0, next = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = cell + vec2(x, y), d = c + 0.5 + (vec2(hash(c), hash(c + 71.0)) - 0.5) * 0.66 - p;
    float far = dot(d, d);
    if (far < near) { next = near; near = far; id = hash(c + 13.0); } else next = min(next, far);
  }
  return vec2(sqrt(next) - sqrt(near), id);
}
`;

const QUAD_VS = HEAD + `
layout(location = 0) in vec2 corner;
uniform vec4 uView;    // centre and half size, in cells
uniform vec4 uPlace;   // corner and size of the quad, in cells
out vec2 vWorld, vUv;
void main() {
  vUv = corner * 0.5 + 0.5;
  vWorld = uPlace.xy + vUv * uPlace.zw;
  vec2 clip = (vWorld - uView.xy) / uView.zw;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

// Kinds: 0 grass 1 path 2 cobble 3 sand 4 snow 5 ice 6 mud 7 cave 8 water | exact cells: 9 boards 10 tiles 11 rug 12 bridge 13 field 14 wall
const BAKE_FS = HEAD + NOISE + `
in vec2 vWorld;
uniform usampler2D uTiles;   // kind, flags, the natural ground under or around it
uniform ivec2 uMap;
uniform int uTurn;           // 0 paints the strongest kind of ground, 1 lays the second one over it
uniform int uWall;           // 0 cliff, 1 masonry, 2 the walls of a room, 3 cave, 4 broken masonry in the open
uniform vec3 uPal[10];       // grass, grass in shade, earth, rock, shallow water, deep water, stone floor, boards, wall, trim
out vec4 result;

uvec4 tile(ivec2 c) { return texelFetch(uTiles, clamp(c, ivec2(0), uMap - 1), 0); }
bool wallCell(vec2 p) { return tile(ivec2(floor(p))).r == 14u; }
bool wallAt(vec2 p, vec2 bend) {
  if (uWall != 0 && uWall != 3) return wallCell(p);
  vec2 g = p + bend - 0.5, i = floor(g), f = g - i;
  ivec2 c = ivec2(i);
  float w = 0.0;
  for (int y = 0; y < 2 * uOnce; y++) for (int x = 0; x < 2 * uOnce; x++) if (tile(c + ivec2(x, y)).r == 14u) w += (x == 1 ? f.x : 1.0 - f.x) * (y == 1 ? f.y : 1.0 - f.y);
  return w > 0.5;
}

vec3 grass(vec2 p, float shade, float lush, float mid, vec2 dab, vec2 fleck) {
  float big = cloud(p * 0.16);
  vec3 c = mix(uPal[0], uPal[1], smoothstep(0.35, 0.75, big * 0.7 + mid * 0.3) * 0.62 + shade * 0.5);
  c *= 0.93 + 0.13 * dab.y + 0.08 * fleck.y;
  c = mix(c, c * vec3(1.16, 1.12, 0.86) + 0.02, smoothstep(0.55, 0.8, mid) * 0.5);
  // Small strokes, two blades each, some light and some dark
  vec2 q = vec2(p.x * 3.0, p.y * 3.0), cell = floor(q), at = fract(q) - vec2(0.3 + hash(cell) * 0.4, 0.75);
  float pick = hash(cell + 5.0), y = -at.y / 0.42;
  float blade = step(0.0, y) * step(y, 1.0) * smoothstep(0.075, 0.02, min(abs(at.x - y * 0.13), abs(at.x + 0.05 + y * 0.1)) + y * 0.035);
  c = mix(c, pick > 0.72 ? c * 1.22 + 0.03 : c * 0.76, blade * step(0.42 - lush * 0.4, pick) * 0.85);
  if (lush > 0.0) c *= 0.93 + 0.1 * noise(vec2(p.x * 11.0, p.y * 4.0));
  // A few tiny flowers
  vec2 r = p * 2.3, k = floor(r), d = fract(r) - 0.3 - 0.4 * vec2(hash(k + 3.0), hash(k + 8.0));
  float bloom = step(0.955, hash(k + 31.0)) * step(shade, 0.5);
  c = mix(c, hash(k + 2.0) > 0.5 ? vec3(1.0, 0.97, 0.86) : vec3(1.0, 0.86, 0.4), bloom * smoothstep(0.11, 0.08, length(d * vec2(1.0, 1.2))));
  return c;
}

vec3 cobbles(vec2 p, vec3 m, vec2 s, vec2 up) {
  vec3 c = m * (0.92 + 0.14 * s.y + 0.08 * noise(p * 9.0));
  c = mix(c, c * vec3(1.05, 0.98, 0.9), step(0.7, fract(s.y * 7.0)));
  c *= 1.0 + 0.16 * (smoothstep(0.3, 0.02, up.x) * step(0.12, s.x) * -1.0 + smoothstep(0.1, 0.4, s.x) * 0.6);
  return mix(m * vec3(0.72, 0.67, 0.7), c, smoothstep(0.03, 0.14, s.x));
}

vec3 surface(int kind, vec2 p, float shade, float lush) {
  float mid = cloud(kind == 0 ? p * 0.7 + 9.0 : p * 0.8 + 3.0), fine = noise(p * 11.0);
  // Every kind of ground has its stones from the same two calls: a call in each kind made Windows take half a minute to start.
  vec2 at = p * 5.0, over = p * 5.6;
  if (kind == 0) { at = vec2(p.x * 3.6 + mid * 1.6, p.y * 6.4); over = vec2(p.x * 9.0, p.y * 14.0) + mid; }
  else if (kind == 2) { at = p * vec2(3.5, 4.3); over = (p - vec2(0.022, 0.026)) * vec2(3.5, 4.3); }
  else if (kind == 4) at = p * vec2(1.4, 2.4) + mid;
  else if (kind == 5) at = p * 0.7 + mid * 0.5;
  else if (kind == 7) at = p * vec2(1.2, 1.6) + mid;
  vec2 s = stones(at), g = stones(over);
  if (kind == 0) return grass(p, shade, lush, mid, s, g);
  if (kind == 1) {
    vec3 c = uPal[2] * (0.9 + 0.2 * mid + 0.06 * fine);
    c = mix(c, uPal[2] * (0.74 + s.y * 0.44), step(0.8, s.y) * smoothstep(0.08, 0.16, s.x));
    c *= 1.0 - 0.1 * smoothstep(0.55, 0.62, noise(vec2(p.x * 1.4, p.y * 4.6)));
    return c;
  }
  if (kind == 2) return cobbles(p, uPal[6], s, g);
  if (kind == 3) {
    float dune = sin(p.y * 7.0 + cloud(p * 0.5) * 9.0 + p.x * 0.7);
    vec3 c = vec3(0.96, 0.85, 0.61) * (0.94 + 0.1 * mid);
    c *= 1.0 + 0.05 * smoothstep(0.3, 0.9, dune) - 0.05 * smoothstep(-0.3, -0.9, dune);
    vec2 k = floor(p * 7.0), d = fract(p * 7.0) - 0.25 - 0.5 * vec2(hash(k + 3.0), hash(k + 8.0));
    return mix(c, c * 0.8, step(0.86, hash(k)) * smoothstep(0.2, 0.1, length(d * vec2(1.0, 1.5))) * 0.7);
  }
  if (kind == 4) {
    vec3 c = mix(vec3(0.86, 0.92, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.3, 0.65, mid)) * (0.97 + 0.04 * s.y);
    return mix(c, vec3(0.78, 0.86, 0.98), smoothstep(0.64, 0.72, noise(vec2(p.x * 1.1, p.y * 3.4) + 5.0)) * 0.45) + step(0.975, hash(p * 17.0)) * 0.05;
  }
  if (kind == 5) {
    vec3 c = mix(vec3(0.6, 0.83, 0.95), vec3(0.8, 0.94, 1.0), mid);
    c = mix(c, vec3(0.95, 1.0, 1.0), smoothstep(0.035, 0.012, s.x) * 0.8);
    float glint = fract((p.x + p.y * 0.5) * 0.4 + mid * 0.2);
    return mix(c, vec3(1.0), smoothstep(0.42, 0.45, glint) * smoothstep(0.56, 0.53, glint) * 0.35);
  }
  if (kind == 6) {
    vec3 c = uPal[2] * vec3(0.72, 0.7, 0.66) * (0.86 + 0.26 * mid);
    float pool = smoothstep(0.6, 0.66, cloud(p * 0.9 + 20.0));
    return mix(c, vec3(0.5, 0.56, 0.5), pool * 0.55) * (0.96 + 0.08 * fine);
  }
  if (kind == 7) {
    vec3 c = uPal[6] * (0.86 + 0.2 * s.y + 0.14 * (mid - 0.5));
    c *= mix(0.8, 1.0, smoothstep(0.01, 0.06, s.x));
    return mix(c, uPal[6] * (0.72 + g.y * 0.6), step(0.95, g.y) * 0.7 * smoothstep(0.08, 0.16, g.x));
  }
  return uPal[4];
}

vec3 built(int kind, vec2 p, uint flags) {
  vec2 c = floor(p), f = fract(p);
  float mid = cloud(p * 0.8 + 3.0);
  if (kind == 9 || kind == 12) {
    bool upright = kind == 12 && flags == 1u;
    vec2 q = upright ? p.yx : p;
    float row = floor(q.y * 3.0), along = q.x + hash(vec2(row, 4.0)) * 3.0, plank = floor(along / 2.6);
    float id = hash(vec2(plank, row)), v = fract(q.y * 3.0), e = fract(along / 2.6) * 2.6;
    vec3 m = uPal[7] * (0.86 + 0.2 * id) * (0.95 + 0.1 * noise(vec2(along * 1.6, q.y * 26.0)));
    m *= 1.0 + 0.09 * smoothstep(0.3, 0.1, v);
    m = mix(m * 0.52, m, smoothstep(0.0, 0.07, v) * smoothstep(1.0, 0.95, v) * smoothstep(0.0, 0.03, e) * smoothstep(2.6, 2.57, e));
    float peg = smoothstep(0.05, 0.03, length(vec2(min(e, 2.6 - e) - 0.12, (v - 0.5) / 3.0)));
    return mix(m, m * 0.6, peg);
  }
  if (kind == 10) {
    float half_ = mod(c.x + c.y, 2.0), id = hash(c + 3.0);
    vec3 m = uPal[6] * (0.93 + 0.1 * id + 0.09 * (mid - 0.5)) * (half_ > 0.5 ? 1.0 : 0.91);
    vec2 e = min(f, 1.0 - f);
    float joint = min(e.x, e.y);
    m *= 1.0 + 0.1 * smoothstep(0.1, 0.04, min(f.x, f.y)) - 0.1 * smoothstep(0.1, 0.04, min(1.0 - f.x, 1.0 - f.y));
    vec2 s = stones(p * 1.3 + 11.0);
    m *= 1.0 - 0.16 * smoothstep(0.03, 0.01, s.x) * step(0.72, hash(c + 40.0));
    return mix(m * 0.62, m, smoothstep(0.012, 0.045, joint));
  }
  if (kind == 11) {
    bool l = tile(ivec2(c) + ivec2(-1, 0)).r != 11u, r = tile(ivec2(c) + ivec2(1, 0)).r != 11u, u = tile(ivec2(c) + ivec2(0, -1)).r != 11u, d = tile(ivec2(c) + ivec2(0, 1)).r != 11u;
    float e = min(min(l ? f.x : 1.0, r ? 1.0 - f.x : 1.0), min(u ? f.y : 1.0, d ? 1.0 - f.y : 1.0));
    vec3 m = uPal[9] * (0.96 + 0.06 * noise(p * vec2(30.0, 8.0)));
    vec2 k = abs(fract(p * 1.0) - 0.5);
    m = mix(m, m * 1.22 + 0.03, smoothstep(0.24, 0.2, k.x + k.y) * smoothstep(0.1, 0.14, k.x + k.y));
    m = mix(m, vec3(0.94, 0.77, 0.34), smoothstep(0.12, 0.135, e) * smoothstep(0.215, 0.2, e));
    return m * mix(0.72, 1.0, smoothstep(0.0, 0.03, e));
  }
  float row = fract(p.y * 2.0), clod = noise(p * 8.0);      // a field, in furrows
  vec3 m = uPal[2] * vec3(0.66, 0.56, 0.52) * (0.82 + 0.34 * smoothstep(0.1, 0.5, row) * smoothstep(1.0, 0.6, row) + 0.12 * clod);
  return mix(m, m * 1.25, step(0.8, noise(p * 13.0)) * 0.4);
}

/** The two strongest kinds of ground round a point and how strong they are. */
void blend(vec2 p, vec2 bend, out int one, out int two, out float a, out float b, out float shade, out float lush) {
  vec2 g = p + bend - 0.5, i = floor(g), f = g - i;
  f = mix(f, f * f * (3.0 - 2.0 * f), 0.5);
  float w[9];
  for (int n = 0; n < 9; n++) w[n] = 0.0;
  shade = 0.0; lush = 0.0;
  for (int y = 0; y < 2 * uOnce; y++) for (int x = 0; x < 2 * uOnce; x++) {
    uvec4 t = tile(ivec2(i) + ivec2(x, y));
    float k = (x == 1 ? f.x : 1.0 - f.x) * (y == 1 ? f.y : 1.0 - f.y);
    w[int(t.b)] += k;
    if (t.g == 2u) shade += k;
    if (t.g == 3u) lush += k;
  }
  one = 0; two = 0; a = -1.0; b = -1.0;
  for (int n = 0; n < 9 * uOnce; n++) { if (w[n] > a) { b = a; two = one; a = w[n]; one = n; } else if (w[n] > b) { b = w[n]; two = n; } }
}
float over = 0.0;            // how much of the second kind shows
bool made(vec2 p) { uint kind = tile(ivec2(floor(p))).r; return kind >= 9u && kind < 14u; }

/** The floor at a point, and how much it is water (0.5 at the bank, 1 far out). */
vec4 ground(vec2 p, vec2 bend) {
  if (made(p)) { uvec4 here = tile(ivec2(floor(p))); return vec4(built(int(here.r), p, here.g), 0.0); }
  int one, two;
  float a, b, shade, lush;
  blend(p, bend, one, two, a, b, shade, lush);
  float gap = a - b;
  // One kind each time: with both in one program Windows took half a minute to start
  vec3 c = uTurn == 1 && two == 8 ? uPal[2] * 0.82 : surface(uTurn == 1 ? two : one, p, shade, lush);
  if (b > 0.0 && one != 8) {
    over = 0.5 - 0.5 * smoothstep(0.0, 0.09, gap);
    // A darker lip where grass and snow lie over lower ground
    c *= 1.0 - 0.17 * smoothstep(0.16, 0.05, gap) * (one == 0 || one == 4 ? 0.3 : 1.0);
  }
  if (one == 8) c = mix(uPal[4], uPal[5], smoothstep(0.55, 1.0, a) * 0.8 + 0.25 * (cloud(p * 0.5) - 0.5));
  return vec4(c, one == 8 ? a : 0.0);
}
bool water(vec2 p, vec2 bend) {
  int one, two;
  float a, b, shade, lush;
  blend(p, bend, one, two, a, b, shade, lush);
  return !made(p) && one == 8 && a > 0.0;
}

vec3 face(vec2 p, float t, float high) {      // t: 0 at the foot, 1 at the top
  float up = t * high;
  if (uWall == 2) {
    vec3 c = uPal[8] * (0.97 + 0.05 * noise(p * vec2(3.0, 9.0)));
    float stripe = fract(p.x * 1.5);
    c *= 1.0 - 0.05 * smoothstep(0.46, 0.5, abs(stripe - 0.5)) - 0.03 * step(0.5, fract(p.x * 0.75));
    if (up < 0.62) { float board = fract(p.x * 3.0); c = uPal[7] * vec3(0.86, 0.8, 0.78) * (0.92 + 0.12 * hash(vec2(floor(p.x * 3.0), 2.0))); c *= mix(0.68, 1.0, smoothstep(0.0, 0.08, board)); }
    c = mix(c, uPal[7] * 1.08, smoothstep(0.045, 0.035, abs(up - 0.63)));
    c = mix(c, uPal[7] * 0.7, smoothstep(0.1, 0.09, up));
    c = mix(c, uPal[7] * 0.82, smoothstep(high - 0.13, high - 0.12, up));
    return c * (0.9 + 0.14 * t);
  }
  if (uWall == 1 || uWall == 4) {
    vec2 b = vec2(p.x * 1.6, up * 3.0);
    b.x += mod(floor(b.y), 2.0) * 0.5;
    vec2 e = min(fract(b), 1.0 - fract(b)) * vec2(0.62, 0.34);
    float id = hash(floor(b) + 9.0);
    vec3 c = uPal[8] * (0.82 + 0.26 * id + 0.12 * (cloud(vec2(p.x, up) * 3.0) - 0.5));
    c = mix(c * 0.56, c, smoothstep(0.008, 0.035, min(e.x, e.y)));
    if (uWall == 4) c = mix(c, uPal[1] * 0.9, smoothstep(0.6, 0.7, cloud(vec2(p.x * 1.3, up * 1.6) + 30.0)) * 0.8);
    c = mix(c, uPal[8] * 1.18, smoothstep(high - 0.17, high - 0.15, up));
    return c * (0.72 + 0.34 * t);
  }
  vec2 s = stones(vec2(p.x * 1.7 + noise(vec2(p.x, up)) * 0.6, up * 2.3)), lit = stones(vec2((p.x - 0.05) * 1.7 + noise(vec2(p.x, up)) * 0.6, (up + 0.05) * 2.3));
  vec3 c = uPal[3] * (0.8 + 0.32 * s.y + 0.1 * noise(p * vec2(9.0, 3.0)));
  c *= mix(0.62, 1.0, smoothstep(0.0, 0.09, s.x)) + 0.16 * smoothstep(0.1, 0.02, lit.x) * smoothstep(0.04, 0.12, s.x);
  return c * (0.66 + 0.46 * t);
}

void main() {
  vec2 p = vWorld;
  vec2 bend = vec2(noise(p * 1.3) + noise(p * 3.4 + 4.0) * 0.45, noise(p * 1.3 + 40.0) + noise(p * 3.4 + 60.0) * 0.45) - 0.72;
  vec2 rough = bend * 0.42;
  bool wall = wallAt(p, rough);
  vec4 c = ground(p, wall ? rough : bend * 0.5);
  if (uTurn == 1 && (over <= 0.0 || (wall && uWall != 0))) discard;
  if (wall) {
    float high = uWall == 2 ? 1.95 : uWall == 1 ? 1.7 : uWall == 3 ? 1.5 : 1.25, foot = 9.0, back = 9.0;
    for (int n = 1; n <= 20 * uOnce; n++) { float d = float(n) * 0.1; if (!wallAt(p + vec2(0.0, d), rough)) { foot = d; break; } }
    if (foot < 9.0) { float lo = foot - 0.1, hi = foot; for (int n = 0; n < 4 * uOnce; n++) { float m = (lo + hi) * 0.5; if (wallAt(p + vec2(0.0, m), rough)) lo = m; else hi = m; } foot = hi; }
    for (int n = 1; n <= 20 * uOnce; n++) { float d = float(n) * 0.1; if (!wallAt(p - vec2(0.0, d), rough)) { back = d; break; } }
    if (foot + back < high + 0.26) high = max(0.3, foot + back - 0.26);
    float rim = uWall == 0 ? (noise(vec2(p.x * 2.6, 3.0)) - 0.5) * 0.16 : 0.0;
    if (foot < high + rim) {
      if (uTurn == 1) discard;
      result = vec4(face(p, clamp(foot / high, 0.0, 1.0), high), 1.0);
      if (uWall == 0) result.rgb = mix(result.rgb, uPal[1] * 0.62, smoothstep(high + rim - 0.15, high + rim - 0.1, foot + 0.05 * noise(p * 9.0)));
      return;
    }
    vec3 cap;
    float edge = 9.0;
    for (int n = 0; n < 12 * uOnce; n++) { float t = float(n) * 0.5236; for (int k = 1; k <= 5 * uOnce; k++) { float d = float(k) * 0.12; if (!wallAt(p + vec2(cos(t), sin(t)) * d, rough)) { edge = min(edge, d); break; } } }
    float brow = foot - high;
    if (uWall == 0) {
      cap = c.rgb * 1.05;
      cap *= mix(0.72, 1.0, smoothstep(0.0, 0.1, brow)) * mix(0.82, 1.0, smoothstep(0.1, 0.3, edge));
    } else if (uWall == 4) {
      cap = uPal[8] * (1.02 + 0.12 * hash(floor(p * vec2(1.6, 3.0)) + 2.0)) * mix(0.7, 1.0, smoothstep(0.0, 0.06, brow));
      cap = mix(cap, uPal[0] * 0.95, smoothstep(0.5, 0.6, cloud(p * 1.4 + 8.0)) * 0.85);
    } else {
      vec3 dark = uWall == 2 ? vec3(0.17, 0.115, 0.14) : uPal[8] * 0.2;
      cap = mix(uWall == 2 ? uPal[7] * 0.7 : uWall == 3 ? uPal[3] * 0.6 : uPal[8] * 0.66, dark, smoothstep(0.1, uWall == 3 ? 0.6 : 0.2, min(edge, brow + 0.1) + (uWall == 3 ? (cloud(p * 2.0) - 0.5) * 0.3 : 0.0)));
      cap *= mix(0.7, 1.0, smoothstep(0.0, 0.04, brow));
    }
    result = vec4(cap, uTurn == 1 ? over : 1.0);
    return;
  }
  // The far bank is a small step down to the water
  if (c.a > 0.0) {
    if (!water(p - vec2(0.0, 0.2), bend * 0.5)) { result = vec4(uPal[2] * vec3(0.62, 0.56, 0.56) * (0.85 + 0.3 * noise(p * vec2(8.0, 3.0))), 1.0); return; }
  }
  // Shade at the foot of walls: they stand to the north and west of it
  float shade = 0.0;
  for (int n = 1; n <= 4 * uOnce; n++) { float d = float(n) * 0.13; if (wallAt(p - vec2(d * 0.55, d), rough)) shade = max(shade, 1.0 - d / 0.65); if (wallAt(p - vec2(d, 0.0), rough)) shade = max(shade, 0.7 - d); }
  c.rgb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.7), shade * 0.85);
  result = vec4(c.rgb, uTurn == 1 ? over : c.a > 0.0 ? 0.5 - 0.5 * clamp((c.a - 0.5) * 2.0, 0.0, 1.0) : 1.0);
}`;

const FLOOR_FS = HEAD + NOISE + `
in vec2 vWorld, vUv;
uniform sampler2DArray uGround;
uniform sampler2D uLight;
uniform vec4 uView;
uniform float uLayer, uTime, uEdge;
uniform vec3 uFoam;
out vec4 result;
void main() {
  vec4 s = textureLod(uGround, vec3(vUv * (1.0 - 2.0 * uEdge) + uEdge, uLayer), 0.0);
  vec3 c = s.rgb;
  float wet = smoothstep(0.72, 0.56, s.a);
  if (wet > 0.0) {
    float out_ = clamp(1.0 - s.a * 2.0, 0.0, 1.0), t = uTime;
    vec2 q = vWorld * vec2(1.0, 1.7);
    q += (vec2(noise(q * 1.3 + t * 0.25), noise(q * 1.3 + 9.0 - t * 0.2)) - 0.5) * 0.9;
    vec2 a = stones(q * 0.95 + vec2(t * 0.1, sin(t * 0.3) * 0.2)), b = stones(q * 1.6 - vec2(t * 0.13, t * 0.05) + 7.0);
    float veil = smoothstep(0.35, 0.65, noise(vWorld * 0.7 + vec2(t * 0.12, 0.0)));
    float net = (smoothstep(0.13, 0.0, a.x) * 0.5 + smoothstep(0.1, 0.0, b.x) * 0.3) * veil;
    vec3 w = c + net * uFoam * 0.15;
    float lap = 0.1 + 0.07 * sin(t * 1.1 + noise(vWorld * 0.9) * 6.0);
    float foam = smoothstep(0.035, 0.0, abs(out_ - lap) - 0.02 - 0.03 * noise(vWorld * 4.0 + t * 0.3)) + smoothstep(0.03, 0.0, out_) * 0.7;
    w = mix(w, uFoam, clamp(foam, 0.0, 1.0) * 0.72);
    float glint = step(0.986, hash(floor(vWorld * 5.0) + floor(t * 1.4 + hash(floor(vWorld * 5.0)) * 3.0))) * smoothstep(0.2, 0.5, out_);
    vec2 g = abs(fract(vWorld * 5.0) - 0.5);
    w += glint * smoothstep(0.3, 0.0, g.x + g.y * 3.0) * 0.5;
    c = mix(c, w, wet);
  }
  vec3 light = textureLod(uLight, (vWorld - uView.xy) / uView.zw * vec2(0.5, -0.5) + 0.5, 0.0).rgb * 2.0;
  result = vec4(c * light, 1.0);
}`;

// Light is halved in its texture to leave room above 1.
const LIGHT_FS = HEAD + NOISE + `
in vec2 vWorld;
uniform vec3 uAmbient;
uniform float uClouds, uTime;
out vec4 result;
void main() {
  float drift = cloud(vWorld * vec2(0.055, 0.075) - vec2(uTime * 0.018, uTime * 0.007));
  result = vec4(uAmbient * (1.0 - uClouds * smoothstep(0.5, 0.68, drift)) * 0.5, 1.0);
}`;

const SPRITE_VS = HEAD + `
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place;   // x, y, half width, half height
layout(location = 2) in vec4 pose;    // cos, sin, mode + 16 * layer, extra
layout(location = 3) in vec4 rect;    // place in the painting; for a RING: inner edge, softness, dashes, fill
layout(location = 4) in vec4 tint;
uniform vec4 uView;
uniform float uTime;
out vec2 vUv, vLocal, vWorld;
flat out vec4 vTint, vRect;
flat out vec3 vPose;                  // mode, layer, extra
void main() {
  float mode = mod(pose.z, 16.0);
  vUv = rect.xy + (corner * 0.5 + 0.5) * rect.zw;
  vLocal = corner;
  vec2 p = corner * place.zw;
  if (mode == ${TREE}.0) p.x += (0.5 - corner.y * 0.5) * sin(uTime * 1.2 + place.x * 0.8 + place.y * 0.5) * pose.w;
  vWorld = place.xy + vec2(p.x * pose.x - p.y * pose.y, p.x * pose.y + p.y * pose.x);
  vTint = tint;
  vRect = rect;
  vPose = vec3(mode, floor(pose.z / 16.0), pose.w);
  vec2 clip = (vWorld - uView.xy) / uView.zw;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const SPRITE_FS = HEAD + NOISE + `
in vec2 vUv, vLocal, vWorld;
flat in vec4 vTint, vRect;
flat in vec3 vPose;
uniform sampler2DArray uArt;
uniform sampler2D uLight;
uniform vec4 uView;
uniform float uTime, uScale;   // uScale: what the light texture needs, 0.5, or 1 on the screen
out vec4 result;

vec4 painting() {   // four reads, so that small sprites stay smooth without smaller copies of every painting
  vec2 dx = dFdx(vUv) * 0.25, dy = dFdy(vUv) * 0.25, lo = min(vRect.xy, vRect.xy + vRect.zw), hi = max(vRect.xy, vRect.xy + vRect.zw);
  #define READ(v) textureLod(uArt, vec3(clamp(v, lo, hi), vPose.y), 0.0)
  return (READ(vUv + dx * 1.0 + dy * 0.5) + READ(vUv - dx * 1.0 - dy * 0.5) + READ(vUv + dx * 0.5 - dy * 1.0) + READ(vUv - dx * 0.5 + dy * 1.0)) * 0.25;
}

vec4 flame() {
  float up = 0.5 - vLocal.y * 0.5, own = vPose.z * 17.0, t = uTime * 1.5;
  float x = vLocal.x + (noise(vec2(own + up * 2.6 - t * 2.0, own)) - 0.5) * 0.6 * up;
  float n = noise(vec2(x * 3.0 + own, vLocal.y * 1.6 + t * 2.6)) * 0.62 + noise(vec2(x * 6.5 + own, vLocal.y * 3.2 + t * 4.4)) * 0.38;
  float wide = 0.8 * pow(max(1.0 - up, 0.0), 0.7) * smoothstep(-0.12, 0.16, up);
  float v = (1.0 - abs(x) / (wide + 0.001)) * 1.25 + 0.1 - n * (0.25 + up * 1.2);
  float body = smoothstep(0.0, 0.16, v);
  vec3 c = mix(vTint.rgb * vec3(0.85, 0.5, 0.45), vTint.rgb, smoothstep(0.05, 0.3, v));
  c = mix(c, vTint.rgb * 0.5 + vec3(0.5, 0.42, 0.2), smoothstep(0.3, 0.55, v));
  c = mix(c, vec3(1.0, 0.97, 0.82), smoothstep(0.62, 0.95, v));
  return vec4(c, 0.8) * body * vTint.a;
}

void main() {
  int mode = int(vPose.x + 0.5);
  float a = vTint.a, d = length(vLocal);
  if (mode == ${SHADOW}) {
    float k = vPose.z > 0.5 ? smoothstep(1.0, 0.7, abs(vLocal.x)) * smoothstep(1.0, 0.7, abs(vLocal.y)) : smoothstep(1.0, 0.55, d);
    result = vec4(vTint.rgb, 1.0) * k * a; return;
  }
  if (mode == ${DISC}) { float k = max(1.0 - d, 0.0); result = vec4(vTint.rgb * k * k * (3.0 - 2.0 * k) * a * uScale, 0.0); return; }
  if (mode == ${RING}) {
    float soft = max(vRect.y, fwidth(d) * 1.4), k = smoothstep(vRect.x - soft, vRect.x, d) * smoothstep(1.0, 1.0 - soft, d);
    if (vRect.z > 0.0) k *= smoothstep(0.2, 0.27, abs(fract(atan(vLocal.y, vLocal.x) / 6.28319 * vRect.z + uTime * 0.22) - 0.5));
    k = max(k, d < vRect.x ? vRect.w * (0.35 + 0.65 * smoothstep(0.0, 1.0, d)) : 0.0) * a;
    result = vec4(vTint.rgb * k, k * (1.0 - vPose.z)); return;
  }
  if (mode == ${FLAME}) { result = flame(); return; }
  if (mode == ${SOLID}) { result = vPose.z > 0.5 ? vec4(vTint.rgb * a, 0.0) : vec4(vTint.rgb, 1.0) * a; return; }
  if (mode == ${BEAM}) {
    float k = pow(max(1.0 - abs(vLocal.x), 0.0), 1.6) * smoothstep(-1.0, -0.2, vLocal.y) * smoothstep(1.0, 0.93, vLocal.y + 0.06 * vLocal.x * vLocal.x);
    k *= 0.8 + 0.35 * noise(vec2(vLocal.x * 7.0 + vPose.z * 9.0, uTime * 3.0));
    result = vec4(mix(vTint.rgb, vec3(1.0), k * 0.5) * k * a, 0.0); return;
  }
  if (mode == ${BOLT}) {
    float s = vPose.z * 31.0, y = vLocal.y * 3.0, bend = (noise(vec2(y * 1.4, s)) - 0.5) * 1.1 + (noise(vec2(y * 4.4, s + 5.0)) - 0.5) * 0.5;
    bend *= smoothstep(1.0, 0.7, vLocal.y);
    float far = abs(vLocal.x - bend), k = smoothstep(0.09, 0.03, far), halo = pow(max(1.0 - far * 1.4, 0.0), 4.0);
    result = vec4((vec3(1.0) * k + vTint.rgb * halo * 0.9) * a, k * a); return;
  }
  vec4 s = painting();
  if (s.a * a < 0.004) discard;
  if (mode == ${GLOW}) { result = vec4(vTint.rgb * s.rgb * a, 0.0); return; }
  if (mode == ${INKED}) { result = vec4(s.rgb * vTint.rgb, s.a) * a; return; }
  vec3 light = textureLod(uLight, (vWorld - uView.xy) / uView.zw * vec2(0.5, -0.5) + 0.5, 0.0).rgb * 2.0;
  float flash = 0.0;
  if (mode == ${SPRITE}) { float lift = floor(vPose.z) / 10.0; flash = fract(vPose.z); light = max(light, mix(light, vec3(0.94, 0.96, 1.06), 0.7) * lift); }
  result = vec4(mix(s.rgb * vTint.rgb * light, vec3(s.a), flash), s.a) * a;
}`;

/* ---------------------------------------------------------------- 2. Small paintings and tables */

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const lerp = (a, b, t) => a + (b - a) * t;
const colours = new Map();
/** '#rrggbb' as three numbers from 0 to 1. */
function rgb(hex) {
  let c = colours.get(hex);
  if (!c) colours.set(hex, c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
  return c;
}

// Colours: grass, grass in shade, earth, rock, shallow water, deep water, stone floor, boards, wall, rug.
const THEMES = {
  town: { base: 0, wall: 0, sky: 'petal', pal: ['#8cc658', '#66a94c', '#d3ac76', '#b7a184', '#5fc3d6', '#2f86bd', '#c9bba8', '#c08a56', '#cdb99c', '#b8434a'] },
  meadow: { base: 0, wall: 0, sky: 'petal', pal: ['#92cb55', '#6bb04a', '#d2a76b', '#b59c7c', '#5cc4d8', '#2d88c2', '#c4b8a6', '#b98350', '#c9b698', '#b8434a'] },
  woods: { base: 0, wall: 0, sky: 'leaf', pal: ['#6fae4a', '#458a45', '#a98459', '#94917e', '#4eb4ae', '#256f8c', '#a9aa9a', '#a87747', '#a7a690', '#8f4a5a'] },
  mine: { base: 7, wall: 3, sky: 'dust', deep: true, pal: ['#8a8f6a', '#6c7458', '#a08066', '#94808a', '#4fc4d0', '#1e6a90', '#b39c94', '#b07f4e', '#94808a', '#8f4a5a'] },
  shore: { base: 3, wall: 0, sky: null, pal: ['#a6cc5e', '#7fb352', '#dcb67c', '#c3ad93', '#6ad6d8', '#2b93c8', '#cfc2ad', '#c4935e', '#d2bf9f', '#3f8fae'] },
  desert: { base: 3, wall: 0, sky: 'dust', pal: ['#b7c25e', '#96a850', '#dba867', '#d79b64', '#57cfc8', '#2489a8', '#e2c08c', '#bf8850', '#dfb27a', '#b8434a'] },
  crypt: { base: 7, wall: 1, sky: 'dust', deep: true, pal: ['#7f8a6c', '#616e5c', '#8a7768', '#8f8794', '#6a5fa8', '#2a2452', '#b0a4a8', '#8f6a4c', '#a197a4', '#7a3a72'] },
  marsh: { base: 0, wall: 0, sky: 'firefly', pal: ['#97ab5a', '#6d8c50', '#94785a', '#8f9078', '#7fa67c', '#43705f', '#a8a890', '#9a7850', '#a3a288', '#8a4a5e'] },
  snowfield: { base: 4, wall: 0, sky: 'snow', pal: ['#a8c4a4', '#86a894', '#a98f7c', '#93a7ba', '#7fcbe6', '#3f86b8', '#b9c3cf', '#a87a56', '#a9b8c8', '#a83f4c'] },
  ruins: { base: 0, wall: 4, sky: 'leaf', pal: ['#c9b152', '#a8944a', '#cfa06c', '#c2ab88', '#5fbfb8', '#2c7d92', '#d2bd98', '#b07e50', '#d5c09a', '#a8485a'] },
  keep: { base: 7, wall: 1, sky: 'ember', deep: true, pal: ['#7a7a78', '#5f6068', '#7c6a70', '#75687e', '#b0405a', '#471a34', '#9a90a4', '#86604e', '#857a92', '#a02c44'] },
  indoor: { base: 9, wall: 2, sky: null, inside: true, pal: ['#8cc658', '#66a94c', '#cfa877', '#b7a184', '#7fd8e4', '#3f9ec6', '#dccfbd', '#c08c58', '#f1dcb4', '#b54a52'] },
};
for (const [other, name] of Object.entries({ field: 'meadow', forest: 'woods', cave: 'mine', snow: 'snowfield' })) THEMES[other] = THEMES[name];
const KINDS = { '.': 0, ',': 0, f: 0, ':': 1, '#': 2, s: 3, n: 4, i: 5, m: 6, c: 7, '~': 8, '=': 9, t: 10, r: 11, b: 12, o: 13, X: 14 };

// What the light does through the day: hour, red, green, blue, and how much the lamps count.
const SKY = [[0, 0.44, 0.52, 0.9, 1], [4.6, 0.44, 0.52, 0.9, 1], [6, 0.9, 0.7, 0.76, 0.6], [7.4, 1.04, 0.92, 0.82, 0.05], [10, 1.03, 1.01, 0.97, 0], [16, 1.05, 1, 0.93, 0],
  [17.8, 1.1, 0.86, 0.64, 0.25], [19.2, 0.92, 0.64, 0.7, 0.8], [20.6, 0.52, 0.55, 0.88, 1], [24, 0.44, 0.52, 0.9, 1]];
function skyAt(h) {
  const i = SKY.findIndex(k => k[0] > h), a = SKY[i - 1], b = SKY[i], t = (h - a[0]) / (b[0] - a[0]);
  return a.map((v, k) => lerp(v, b[k], t));
}

// Each element: its light, its deeper colour, and the painting of its sparks.
const ELEMENTS = {
  neutral: ['#fff3c8', '#ffc04a', 'spark'], fire: ['#ffd05a', '#ff5a1f', 'ember'], water: ['#d8f7ff', '#4ab4f4', 'shard'], wind: ['#f4ffb0', '#8fe04a', 'spark'], earth: ['#f0cf90', '#a8743c', 'rock'],
  poison: ['#d8ff8a', '#7a3fc0', 'bubble'], holy: ['#fffbe0', '#ffd86a', 'cross'], shadow: ['#c08aff', '#4a1c78', 'puff'], ghost: ['#f0e2ff', '#a49aff', 'wisp'], undead: ['#c8f0b8', '#5f7a5a', 'skull'],
};
const EMOTES = { love: 'heart', happy: 'star', angry: 'anger', sad: 'broken', '?': 'question', '!': 'exclaim' };

/** Little white or coloured paintings for effects, each on a 64-unit square around its middle. */
const BITS = {
  dot(c) { const g = c.createRadialGradient(0, 0, 0, 0, 0, 31); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); },
  puff(c) { for (const [x, y, r] of [[-9, 4, 17], [10, 6, 16], [0, -8, 18], [0, 5, 18]]) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.6, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); } },
  spark(c) { star(c, 4, 30, 5); c.fillStyle = '#fff'; c.fill(); },
  burst(c) { star(c, 11, 31, 17); c.fillStyle = '#fff'; c.fill(); },
  slash(c) { c.beginPath(); c.arc(0, 14, 36, -2.75, -0.4); c.arc(-2, 25, 37, -0.62, -2.52, true); c.closePath(); c.fillStyle = '#fff'; c.fill(); },
  ember(c) { c.beginPath(); c.moveTo(0, -24); c.quadraticCurveTo(17, 2, 9, 16); c.quadraticCurveTo(0, 26, -10, 15); c.quadraticCurveTo(-16, 4, 0, -24); c.fillStyle = '#fff'; c.fill(); },
  shard(c) { c.beginPath(); for (const [x, y] of [[0, -30], [8, -8], [6, 22], [0, 30], [-7, 20], [-8, -8]]) c.lineTo(x, y); c.closePath(); c.fillStyle = '#eafaff'; c.fill(); c.beginPath(); c.moveTo(0, -30); c.lineTo(8, -8); c.lineTo(6, 22); c.lineTo(0, 30); c.closePath(); c.fillStyle = '#8fd0f5'; c.fill(); c.lineWidth = 2.4; c.strokeStyle = '#3a78b8'; c.stroke(); },
  rock(c) { c.beginPath(); for (const [x, y] of [[-20, 6], [-12, -16], [8, -20], [22, -4], [16, 16], [-8, 19]]) c.lineTo(x, y); c.closePath(); c.fillStyle = '#d9aa70'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#5a3a28'; c.stroke(); c.beginPath(); c.moveTo(-9, -11); c.lineTo(6, -14); c.lineTo(11, -4); c.lineTo(-6, 0); c.closePath(); c.fillStyle = '#f6d5a0'; c.fill(); },
  spike(c) { c.beginPath(); c.moveTo(-15, 31); c.lineTo(-7, -4); c.lineTo(1, -30); c.lineTo(9, 0); c.lineTo(16, 31); c.closePath(); c.fillStyle = '#c08a54'; c.fill(); c.beginPath(); c.moveTo(1, -30); c.lineTo(3, 31); c.lineTo(16, 31); c.lineTo(9, 0); c.closePath(); c.fillStyle = '#8a5a38'; c.fill(); c.beginPath(); c.moveTo(-15, 31); c.lineTo(-7, -4); c.lineTo(1, -30); c.lineTo(9, 0); c.lineTo(16, 31); c.lineWidth = 2.6; c.strokeStyle = '#4a2c22'; c.stroke(); },
  bubble(c) { c.beginPath(); c.arc(0, 0, 20, 0, 7); c.fillStyle = 'rgba(255,255,255,.75)'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.beginPath(); c.arc(-7, -8, 5, 0, 7); c.fillStyle = '#fff'; c.fill(); },
  cross(c) { c.fillStyle = '#fff'; c.fillRect(-5, -26, 10, 52); c.fillRect(-19, -13, 38, 10); },
  wisp(c) { c.beginPath(); c.moveTo(0, -28); c.bezierCurveTo(26, -22, 20, 12, 4, 28); c.bezierCurveTo(10, 8, -4, 10, -8, 24); c.bezierCurveTo(-26, 6, -24, -20, 0, -28); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill(); },
  skull(c) { c.beginPath(); c.arc(0, -5, 19, 0, 7); c.rect(-10, 8, 20, 14); c.fillStyle = '#fff'; c.fill(); c.globalCompositeOperation = 'destination-out'; for (const x of [-8, 8]) { c.beginPath(); c.arc(x, -3, 5.5, 0, 7); c.fill(); } c.fillRect(-1.5, 14, 3, 9); },
  petal(c) { c.beginPath(); c.moveTo(0, -20); c.quadraticCurveTo(20, -4, 0, 20); c.quadraticCurveTo(-20, -4, 0, -20); c.fillStyle = '#fff'; c.fill(); },
  feather(c) { c.beginPath(); c.moveTo(0, -30); c.quadraticCurveTo(15, -6, 3, 20); c.lineTo(0, 30); c.lineTo(-3, 20); c.quadraticCurveTo(-13, -6, 0, -30); c.fillStyle = '#fff'; c.fill(); },
  note(c) { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-9, 17, 9, 7, -0.4, 0, 7); c.fill(); c.fillRect(-4, -26, 5, 43); c.beginPath(); c.moveTo(1, -26); c.quadraticCurveTo(20, -16, 14, 4); c.quadraticCurveTo(12, -9, 1, -11); c.fill(); },
  arrow(c) { c.lineCap = 'round'; for (const [w, k] of [[7, '#4a2c22'], [3.6, '#f2d9a4']]) { c.lineWidth = w; c.strokeStyle = k; c.beginPath(); c.moveTo(-26, 0); c.lineTo(18, 0); c.stroke(); } c.beginPath(); c.moveTo(31, 0); c.lineTo(15, -8); c.lineTo(18, 0); c.lineTo(15, 8); c.closePath(); c.fillStyle = '#eef4fa'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#38405a'; c.stroke(); for (const y of [-7, 7]) { c.beginPath(); c.moveTo(-28, y); c.lineTo(-17, 0); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(); } },
  point(c) { c.beginPath(); c.moveTo(-17, -14); c.lineTo(17, -14); c.lineTo(0, 18); c.closePath(); c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = '#3a2438'; c.stroke(); c.fillStyle = '#fff'; c.fill(); },
  flake(c) { c.lineCap = 'round'; c.lineWidth = 4; c.strokeStyle = '#fff'; for (let i = 0; i < 3; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, -24); c.lineTo(0, 24); c.stroke(); for (const y of [-14, 14]) { c.beginPath(); c.moveTo(-8, y * 1.4); c.lineTo(0, y); c.lineTo(8, y * 1.4); c.stroke(); } } },
};
function star(c, points, outer, inner) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) { const t = i / points * Math.PI, r = i % 2 ? inner : outer; c.lineTo(Math.sin(t) * r, -Math.cos(t) * r); }
  c.closePath();
}
/** One of the steps of a turning circle of signs, already lying on the ground. After an eighth of a turn it looks the same again. */
function paintCircle(c, step) {
  c.scale(1, 0.58);
  c.rotate(step * Math.PI / 4);
  c.strokeStyle = c.fillStyle = '#fff';
  for (const [r, w] of [[60, 3], [51, 1.6], [29, 2]]) { c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  for (const turn of [0, Math.PI / 4]) { c.lineWidth = 1.8; c.beginPath(); for (let i = 0; i < 4; i++) c.lineTo(Math.cos(turn + i * Math.PI / 2) * 50, Math.sin(turn + i * Math.PI / 2) * 50); c.closePath(); c.stroke(); }
  for (let i = 0; i < 8; i++) { c.save(); c.rotate(i * Math.PI / 4 + 0.2); c.translate(0, -55.5); c.fillRect(-1, -3, 2, 6); c.fillRect(-4, -3, 3, 1.8); c.fillRect(1, 1, 3, 1.8); c.restore(); }
}

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/* ---------------------------------------------------------------- 3. The renderer */

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('Runehearth needs WebGL 2 to draw its world, and this browser could not start it. Try another browser, or turn on graphics acceleration in its settings.');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const K = Math.min(screen.width, screen.height) < 600 ? 0.6875 : 1;      // phones get smaller paintings, to save memory
  const SIDE = 2048 * K, [SMALL, TEXT, STILL, FRAME, BIG, LAYERS] = [0, 1, 2, 5, 9, 11];
  const table = Float32Array.from({ length: 1021 }, seeded(77));
  /** A number from 0 to 1 that always belongs to the same place. */
  const own = (x, y, k = 0) => table[(((x * 73 + y * 179 + k * 401) % 1021) + 1021) % 1021];
  const any = (low, high) => low + Math.random() * (high - low);

  let programs, artTexture, groundTexture, groundFrame, dummy, corners, sprites, pools, light = null, lost = false, finished = false;
  let time = 0, frame = 0, last = performance.now(), painted = 0, spent = 0, freely = true;
  const times = { frame: 0, map: 0 };

  /** Starts building a program. The browser goes on with that in the background, as long as nobody asks how it went. */
  function program(vertex, fragment, names) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    return { program: p, names };
  }
  /** Whether the world can be drawn. It never waits: a browser that is kept waiting too long shuts its graphics down. */
  function ready() {
    if (finished || lost || !programs) return finished && !lost;
    const done = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
    if (done && !Object.values(programs).every(at => gl.getProgramParameter(at.program, done))) return false;
    for (const at of Object.values(programs)) {
      const p = at.program;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('Shader: ' + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('') + gl.getProgramInfoLog(p));
      gl.useProgram(p);
      gl.uniform1i(gl.getUniformLocation(p, 'uOnce'), 1);
      for (const name of at.names.split(' ')) at[name] = gl.getUniformLocation(p, name);
    }
    return finished = true;
  }
  function texture(kind, filter, fill) {
    const t = gl.createTexture();
    gl.bindTexture(kind, t);
    fill();
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, name, value);
    return t;
  }
  function bind(unit, kind, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); }

  /** Everything the graphics card holds. Runs again when the browser takes the card away and gives it back. */
  function setUp() {
    finished = false;
    programs = {
      bake: program(QUAD_VS, BAKE_FS, 'uView uPlace uTiles uMap uTurn uWall uPal'),
      floor: program(QUAD_VS, FLOOR_FS, 'uView uPlace uGround uLight uLayer uTime uEdge uFoam'),
      light: program(QUAD_VS, LIGHT_FS, 'uView uPlace uAmbient uClouds uTime'),
      sprite: program(SPRITE_VS, SPRITE_FS, 'uView uTime uArt uLight uScale'),
    };
    artTexture = texture(gl.TEXTURE_2D_ARRAY, gl.LINEAR, () => gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, SIDE, SIDE, LAYERS));
    groundTexture = texture(gl.TEXTURE_2D_ARRAY, gl.LINEAR, () => gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1024 * K, 1024 * K, CHUNKS));
    groundFrame = gl.createFramebuffer();
    dummy = texture(gl.TEXTURE_2D, gl.NEAREST, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)));
    corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    [sprites, pools] = [MAX_SPRITES, MAX_POOLS].map(n => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, n * FIELDS * 4, gl.DYNAMIC_DRAW);
      return b;
    });
    for (let i = 1; i < 5; i++) gl.vertexAttribDivisor(i, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    light = null;
    wide = 0;
    for (const s of shelves) s.clear();
    for (const s of slots) s.key = null;
    frames.clear();
    chunks.clear();
    if (map) tiles = tileTexture();
  }

  /* ---- Paintings: shelves for things of any size, equal slots for the frames of people and monsters ---- */

  const scratch = document.createElement('canvas'), pencil = scratch.getContext('2d', { willReadFrequently: true });

  /** Paints on the spare canvas and copies it into a layer. Returns where it is, as numbers from 0 to 1. */
  function press(layer, x, y, w, h, paint) {
    if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
    else { pencil.setTransform(1, 0, 0, 1, 0, 0); pencil.clearRect(0, 0, w, h); }
    pencil.save();
    paint(pencil);
    pencil.restore();
    bind(0, gl.TEXTURE_2D_ARRAY, artTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, x, y, layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    painted++;
    return { layer, u: (x + 0.5) / SIDE, v: (y + 0.5) / SIDE, w: (w - 1) / SIDE, h: (h - 1) / SIDE, wide: w, high: h };
  }

  /** Room for paintings of any size on some layers. When it is full it forgets everything and starts again. */
  function shelf(first, layers) {
    const kept = new Map();
    let rows = [], layer = 0, y = 0;
    const me = {
      kept,
      clear() { kept.clear(); rows = []; layer = 0; y = 0; me.age++; },
      age: 0,
      get(key, w, h, paint) {
        let r = kept.get(key);
        if (r) return r;
        w = Math.min(SIDE, Math.ceil(w)); h = Math.min(SIDE, Math.ceil(h));
        let row = rows.find(s => s.h >= h && s.h <= h * 1.35 + 8 && s.x + w <= SIDE);
        if (!row) {
          if (y + h > SIDE) { layer++; y = 0; }
          if (layer === layers) { me.clear(); }
          rows.push(row = { layer: first + layer, x: 0, y, h });
          y += h + 2;
        }
        r = press(row.layer, row.x, row.y, w, h, paint);
        r.age = me.age;
        row.x += w + 2;
        kept.set(key, r);
        return r;
      },
    };
    return me;
  }
  const small = shelf(SMALL, 1), text = shelf(TEXT, 1), still = shelf(STILL, FRAME - STILL), shelves = [small, text, still];

  const slots = [], frames = new Map();
  for (const [first, end, across] of [[FRAME, BIG, 8], [BIG, LAYERS, 4]]) {
    for (let l = first; l < end; l++) for (let i = 0; i < across * across; i++) slots.push({ key: null, used: 0, big: across === 4, layer: l, x: i % across * SIDE / across, y: Math.floor(i / across) * SIDE / across, size: SIDE / across });
  }
  /** One frame of a person or monster, painted now if there is time left in this frame; else null. */
  function figure(key, big, must, paint) {
    let s = frames.get(key);
    if (!s) {
      if (!must && !freely && spent > 2) return null;
      const from = performance.now();
      for (const o of slots) if (o.big === big && (!s || o.used < s.used)) s = o;
      if (s.key) frames.delete(s.key);
      s.key = key;
      s.rect = press(s.layer, s.x, s.y, s.size, s.size, paint);
      frames.set(key, s);
      spent += performance.now() - from;
    }
    s.used = frame;
    return s;
  }

  const bit = name => small.get('bit:' + name, 64, 64, c => { c.translate(32, 32); BITS[name](c); });
  const sign = name => small.get('sign:' + name, 72, 72, c => { c.translate(36, 36); c.scale(2, 2); paintSign(c, name); });
  const circle = step => small.get('circle:' + step, 256, 152, c => { c.translate(128, 76); c.scale(2, 2); paintCircle(c, step / 12); });
  const iconBit = look => small.get('icon:' + JSON.stringify(look), 72, 72, c => { c.translate(36, 36); c.scale(2, 2); paintIcon(c, look); });
  const digit = ch => small.get('digit:' + ch, 44, 62, c => outlined(c, ch, 22, 48, 54, 10));
  const word = (say, size = 40) => small.get('word:' + say, say.length * size * 0.68 + 24, size + 22, c => outlined(c, say, (say.length * size * 0.68 + 24) / 2, size + 3, size, 9));
  function outlined(c, say, x, y, size, line) {
    c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = line; c.strokeStyle = '#2c1420'; c.strokeText(say, x, y);
    const g = c.createLinearGradient(0, y - size * 0.75, 0, y); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f4f4f4'); g.addColorStop(1, '#c4c4c4');
    c.fillStyle = g; c.fillText(say, x, y);
  }

  /** Words above somebody's head, sharp at the size of this screen. Kinds: name, shout, bubble, place. */
  function label(say, kind, colour = '#ffffff') {
    const d = dense, size = { name: 13, shout: 15, bubble: 13.5, place: 15 }[kind], font = `${kind === 'bubble' ? 600 : 700} ${size * d}px ${FONT}`;
    const key = `${kind}|${colour}|${d}|${say}`;
    if (text.kept.has(key)) return text.kept.get(key);
    pencil.font = font;
    const lines = [];
    for (const w of say.split(' ')) { const l = lines.at(-1); if (l !== undefined && (kind !== 'bubble' || pencil.measureText(`${l} ${w}`).width < 210 * d)) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
    if (lines.length > 6) { lines.length = 6; lines[5] += ' …'; }
    const wideAs = Math.max(...lines.map(l => pencil.measureText(l).width)), pad = (kind === 'bubble' ? 11 : 5) * d, tail = kind === 'bubble' ? 9 * d : 0, step = size * 1.32 * d;
    const w = wideAs + pad * 2 + 4 * d, h = step * lines.length + (kind === 'bubble' ? 14 : 6) * d + tail;
    return text.get(key, w, h, c => {
      c.font = font; c.textAlign = 'center'; c.lineJoin = 'round';
      if (kind === 'bubble') {
        c.beginPath(); c.roundRect(2 * d, 2 * d, w - 4 * d, h - tail - 4 * d, 11 * d);
        c.fillStyle = '#fffaf0'; c.fill(); c.lineWidth = 2 * d; c.strokeStyle = '#6b4a3a'; c.stroke();
        c.beginPath(); c.moveTo(w / 2 - 7 * d, h - tail - 3 * d); c.lineTo(w / 2, h - 2 * d); c.lineTo(w / 2 + 7 * d, h - tail - 3 * d); c.fill(); c.stroke();
        c.fillRect(w / 2 - 6 * d, h - tail - 5.4 * d, 12 * d, 3 * d);
      }
      lines.forEach((l, i) => {
        const y = (kind === 'bubble' ? 7 : 3) * d + step * (i + 0.76);
        if (kind !== 'bubble') { c.lineWidth = 4 * d; c.strokeStyle = 'rgba(36,18,34,.88)'; c.strokeText(l, w / 2, y); }
        c.fillStyle = kind === 'bubble' ? '#4a3038' : colour; c.fillText(l, w / 2, y);
      });
    });
  }

  /* ---- Size and camera ---- */

  let wide = 0, high = 0, density = 0, dense = 1, zoom = 64, wish = 1, camX = 0, camY = 0, halfW = 1, halfH = 1, shake = 0;

  function resize() {
    if (canvas.clientWidth === wide && canvas.clientHeight === high && devicePixelRatio === density) return;
    wide = canvas.clientWidth; high = canvas.clientHeight; density = devicePixelRatio;
    const w = Math.max(1, wide), h = Math.max(1, high);
    dense = Math.min(density || 1, 2, Math.sqrt(MAX_PIXELS / (w * h)));
    canvas.width = Math.round(w * dense);
    canvas.height = Math.round(h * dense);
    if (light) { gl.deleteTexture(light.texture); gl.deleteFramebuffer(light.frame); }
    const lw = Math.ceil(canvas.width / 4), lh = Math.ceil(canvas.height / 4);
    const t = texture(gl.TEXTURE_2D, gl.LINEAR, () => gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB10_A2, lw, lh)), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    light = { texture: t, frame: f, w: lw, h: lh };
    zoomBy(1);
  }
  function zoomBy(factor) {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, usual = clamp(Math.sqrt(w * h) / 15, 44, 84);
    wish = clamp(wish * factor, 0.55, 1.9);
    zoom = Math.max(usual * wish, w / WIDEST, h / WIDEST);
    halfW = w / zoom / 2;
    halfH = h / zoom / 2;
  }
  function follow(p, step) {
    // Never show what lies beyond the map; a room smaller than the screen sits in the middle.
    // Indoors the view may slide a little past the walls, so that no panel hides the far side of the room.
    const hold = (at, half, size, a = 0, b = 0) => (half * 2 - a - b >= size ? (size - a + b) / 2 : clamp(at, half - a, size - half + b));
    const tall = halfH * 2 * zoom, top = map.indoor ? Math.min(156, tall * 0.2) / zoom : 0, low = map.indoor ? 76 / zoom : 0;
    const x = hold(p.x, halfW, map.w), y = hold(p.y - 0.7, halfH, map.h, top, low);
    camX += (x - camX) * step;
    camY += (y - camY) * step;
    if (Math.abs(x - camX) + Math.abs(y - camY) > 14) [camX, camY] = [x, y];
  }
  const inView = (x, y, r) => Math.abs(x - camX) < halfW + r && Math.abs(y - camY) < halfH + r;
  const screen_ = (x, y) => ({ x: (x - camX + halfW) * zoom, y: (y - camY + halfH) * zoom });

  /* ---- Lists of sprites and of lights ---- */

  const list = new Float32Array(MAX_SPRITES * FIELDS), lamps = new Float32Array(MAX_POOLS * FIELDS), NONE = { layer: 0, u: 0, v: 0, w: 0, h: 0 };
  let count = 0, lampCount = 0;

  function write(to, n, r, x, y, hw, hh, mode, extra, red, green, blue, a, cos, sin) {
    const i = n * FIELDS;
    to[i] = x; to[i + 1] = y; to[i + 2] = hw; to[i + 3] = hh; to[i + 4] = cos; to[i + 5] = sin; to[i + 6] = mode + 16 * r.layer; to[i + 7] = extra;
    to[i + 8] = r.u; to[i + 9] = r.v; to[i + 10] = r.w; to[i + 11] = r.h; to[i + 12] = red; to[i + 13] = green; to[i + 14] = blue; to[i + 15] = a;
  }
  function add(rect, x, y, hw, hh, mode, extra = 0, red = 1, green = 1, blue = 1, a = 1, cos = 1, sin = 0) {
    if (count < MAX_SPRITES) write(list, count++, rect, x, y, hw, hh, mode, extra, red, green, blue, a, cos, sin);
  }
  /** Light on the ground around a point, `r` cells wide. */
  function pool(x, y, r, [red, green, blue], a) {
    if (lampCount < MAX_POOLS && inView(x, y, r)) write(lamps, lampCount++, NONE, x, y, r, r * 0.86, DISC, 0, red, green, blue, a, 1, 0);
  }
  const shape = { layer: 0, u: 0, v: 0, w: 0, h: 0 };
  /** A ring lying on the ground: `line` is its width as a share of the radius. `glow` 1 only adds light. */
  function ring(x, y, r, line, [red, green, blue], a, { dashes = 0, fill = 0, glow = 0, flat = 0.6 } = {}) {
    shape.u = 1 - line - 0.02; shape.v = 0.03; shape.w = dashes; shape.h = fill;
    add(shape, x, y, r, r * flat, RING, glow, red, green, blue, a);
  }
  const box = (x, y, hw, hh, [red, green, blue], a, glow = 0) => add(NONE, x, y, hw, hh, SOLID, glow, red, green, blue, a);
  const halo = (x, y, r, [red, green, blue], a) => add(NONE, x, y, r, r, DISC, 0, red, green, blue, a);
  const flame = (x, y, half, tall, [red, green, blue], a, number = own(Math.round(x * 9), Math.round(y * 9))) => add(NONE, x, y - tall * 0.82, half, tall, FLAME, number, red, green, blue, a);
  const shadow = (x, y, hw, hh, a, square = 0) => add(NONE, x, y, hw, hh, SHADOW, square, 0.16, 0.1, 0.24, a);
  /** A painting measured in screen pixels, whatever the zoom. */
  const flat = (r, x, y, a = 1, scale = 1) => add(r, x, y, r.wide / dense / zoom / 2 * scale, r.high / dense / zoom / 2 * scale, INKED, 0, 1, 1, 1, a);

  /* ---- The ground ---- */

  let map = null, theme = THEMES.town, tiles = null, solid = [], flats = [], objects = [], furnitureMark = '', ground = null;
  const chunks = new Map();

  function readTiles() {
    const { w, h, ground: rows } = map, out = new Uint8Array(w * h * 4), letter = (x, y) => rows[clamp(y, 0, h - 1)][clamp(x, 0, w - 1)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, t = letter(x, y);
      const kind = KINDS[t];
      let under = kind;
      if (kind === undefined || kind > 8) {
        // Trees, rocks and floors stand on whatever is most common around them.
        const near = {};
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const n = KINDS[letter(x + k, y + j)]; if (n < 8) near[n] = (near[n] ?? 0) + 1; }
        const [best] = Object.entries(near).sort((a, b) => b[1] - a[1]);
        under = t === 'b' ? 8 : t === 'T' && near[0] ? 0 : best ? +best[0] : Math.min(theme.base, 7);
      }
      let flag = t === 'T' && under === 0 ? 2 : t === ',' ? 3 : 0;
      if (t === 'b') {
        const end = (dx, dy) => { let n = 1; while (letter(x + dx * n, y + dy * n) === 'b' && n < 40 && x + dx * n > 0 && x + dx * n < w - 1) n++; return letter(x + dx * n, y + dy * n) !== '~'; };
        flag = end(-1, 0) && end(1, 0) && !(end(0, -1) && end(0, 1)) ? 1 : 0;
      }
      out.set([kind ?? under, flag, under, 0], i);
    }
    ground = out;
  }
  const tileTexture = () => texture(gl.TEXTURE_2D, gl.NEAREST, () => {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, map.w, map.h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, ground);
  });

  function bakeChunk(cx, cy, layer) {
    const size = 1024 * K, reach = CHUNK * size / (size - 4), edge = (reach - CHUNK) / 2, b = programs.bake;
    gl.bindFramebuffer(gl.FRAMEBUFFER, groundFrame);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, groundTexture, 0, layer);
    gl.viewport(0, 0, size, size);
    gl.useProgram(b.program);
    bind(0, gl.TEXTURE_2D, tiles);
    gl.uniform1i(b.uTiles, 0);
    gl.uniform2i(b.uMap, map.w, map.h);
    gl.uniform1i(b.uWall, theme.wall);
    gl.uniform3fv(b.uPal, theme.pal.flatMap(rgb));
    gl.uniform4f(b.uPlace, cx * CHUNK - edge, cy * CHUNK - edge, reach, reach);
    gl.uniform4f(b.uView, (cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK, reach / 2, -reach / 2);   // upside down, so row 0 is north
    gl.disable(gl.BLEND);
    gl.uniform1i(b.uTurn, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.uniform1i(b.uTurn, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }

  function drawGround() {
    const x0 = Math.floor((camX - halfW - 0.3) / CHUNK), x1 = Math.floor((camX + halfW + 0.3) / CHUNK), y0 = Math.floor((camY - halfH - 0.3) / CHUNK), y1 = Math.floor((camY + halfH + 0.3) / CHUNK), seen = [];
    let baked = 0;
    const bring = (cx, cy) => {
      const key = cx * 1000 + cy;
      let c = chunks.get(key);
      if (!c) {
        const free = chunks.size < CHUNKS ? chunks.size : [...chunks].sort((a, b) => a[1].used - b[1].used)[0];
        if (Array.isArray(free)) chunks.delete(free[0]);
        c = { layer: Array.isArray(free) ? free[1].layer : free, x: cx, y: cy };
        bakeChunk(cx, cy, c.layer);
        baked++;
        chunks.set(key, c);
      }
      c.used = frame;
      return c;
    };
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) seen.push(bring(x, y));
    // One more, just outside the view, so walking never has to wait for a painting.
    if (!baked && !freely) search: for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (seen.length + 6 < CHUNKS && x >= 0 && y >= 0 && x * CHUNK < map.w && y * CHUNK < map.h && !chunks.has(x * 1000 + y) && inView((x + 0.5) * CHUNK, (y + 0.5) * CHUNK, CHUNK * 0.5 + 3)) { bring(x, y); break search; }
    }
    return seen;
  }

  /* ---- What never moves: trees, rocks, plants, objects ---- */

  /** `box` is [left, above, right, below] in units around the foot; `key` and `paint` name the painting. */
  function stand(key, x, y, [l, t, r, b], paint, more) {
    return { key, x, y, box: [l, t, r, b], paint, rect: null, hw: (l + r) / 128, hh: (t + b) / 128, cx: x + (r - l) / 128, cy: y + (b - t) / 128, fade: 1, mode: SPRITE, sway: 0, flip: 1, tone: 1, ...more };
  }
  function rectOf(s) {
    if (s.rect?.age === still.age) return s.rect;
    const [l, t, r, b] = s.box, k = ((l + r) * (t + b) > 130000 ? 1 : 1.4) * K;
    s.rect = still.get(s.key, (l + r) * k, (t + b) * k, c => { c.scale(k, k); c.translate(l, t); s.rectLights = s.paint(c); });
    if (s.rectLights) s.rect.lights = s.rectLights;
    return s.rect;
  }

  function plantMap() {
    const name = map.theme in { town: 1, indoor: 1 } ? map.theme : Object.keys(THEMES).find(k => THEMES[k] === theme && k in THEMES), out = [], letter = (x, y) => map.ground[y]?.[x] ?? 'T';
    const tuft = (kind, x, y, n, k = 0) => out.push(stand(`tuft:${kind}:${n}`, x, y, [32, 58, 32, 10], c => { paintTuft(c, kind, name, n); }, { mode: TREE, sway: ['grass', 'flower', 'reed', 'fern'].includes(kind) ? 0.035 : 0, flip: own(x * 8 | 0, y | 0, k) < 0.5 ? -1 : 1 }));
    const wild = { ',': { marsh: ['reed', 'grass'], woods: ['fern', 'grass'], shore: ['grass', 'reed'] }[name] ?? ['grass', 'grass'] };
    const strewn = { '.': [0.035, { woods: ['mushroom', 'fern'], marsh: ['mushroom', 'grass'], ruins: ['grass', 'pebble'], desert: ['sprig', 'pebble'] }[name] ?? ['flower', 'grass']], s: [0.03, name === 'shore' ? ['shell', 'pebble'] : ['pebble', 'sprig', 'bones']], c: [0.04, ['pebble']], n: [0.025, ['sprig', 'ice']], m: [0.05, ['reed', 'pebble']], t: [name === 'crypt' ? 0.025 : name === 'ruins' || name === 'desert' ? 0.03 : 0, name === 'crypt' ? ['bones', 'pebble'] : ['pebble', 'grass']] };
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const t = letter(x, y), a = own(x, y), b = own(x, y, 1), c = own(x, y, 2);
      if (t === 'T') {
        const deep = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => letter(x + i, y + j) === 'T');
        if (deep && (x + y) % 2) continue;              // deep in a wood every other tree is enough
        const v = Math.floor(a * 6), size = 0.92 + b * 0.24;
        out.push(stand(`tree:${v}`, x + 0.5 + (b - 0.5) * 0.34, y + 0.86 + (c - 0.5) * 0.2, [84, 176, 84, 14], p => { paintTree(p, name, v); }, { mode: TREE, sway: 0.045, flip: c < 0.5 ? -1 : 1, tone: 0.92 + own(x, y, 3) * 0.12, tall: true, base: 0.62, size }));
      } else if (t === '^') {
        const v = Math.floor(a * 4), glow = v === 3 && { mine: '#6fd8f0', crypt: '#a98af0', keep: '#ff7a8a' }[name];
        out.push(stand(`rock:${v}`, x + 0.5, y + 0.9, [44, 70, 44, 10], p => { paintRock(p, name, v); }, { flip: b < 0.5 ? -1 : 1, base: 0.5, glow: glow && rgb(glow) }));
      } else if (t === 'f') {
        if (own(x, y, 9) < 0.72) tuft('flower', x + a, y + 0.15 + b * 0.95, Math.floor(c * 5), 1);
        else if (c < 0.5) tuft('grass', x + a, y + 0.3 + b * 0.7, Math.floor(b * 3), 1);
      } else if (t === ',') {
        for (const i of [0, 1]) tuft(wild[','][own(x, y, 4 + i) < (name === 'marsh' ? 0.22 : 0.6) ? 0 : 1], x + 0.26 + i * 0.48 + (a - 0.5) * 0.4, y + 0.55 + (own(x, y, 11 + i) - 0.5) * 0.8, Math.floor(own(x, y, 6 + i) * 3), i);
      } else if (strewn[t] && a < strewn[t][0]) {
        const kinds = strewn[t][1];
        tuft(kinds[Math.floor(b * kinds.length)], x + 0.5, y + 0.7, Math.floor(c * 4), 2);
      }
    }
    for (const s of out) if (s.size) { s.hw *= s.size; s.hh *= s.size; s.cy = s.y + (s.cy - s.y) * s.size; }
    return out;
  }
  function standObject(o) {
    const w = o.w ?? 1, h = o.h ?? 1, it = { ...o, w, h }, [l, t, r, b] = objectReach(it), foot = o.y + h, units = [l, t + h * UNIT, w * UNIT + r, b];
    const s = stand('object:' + objectKey(it), o.x, foot, units, c => paintObject(c, it), { object: o, it, tall: (t + h * UNIT) > 150, wideAs: w });
    s.y = foot - 0.02;
    if (o.type === 'crop' && o.owner === 'player') s.crop = null;   // looked up in the garden every frame, see grow()
    return s;
  }
  /** Splits what stands on the map into what is walked on and what people walk around. */
  function furnish(S) {
    const mine = map.id === 'home' ? S.home.furniture : [];
    furnitureMark = JSON.stringify(mine);
    objects = [...map.objects.filter(o => !o.hidden), ...mine.map((f, i) => ({ ...f, type: ITEMS[f.item].object, w: ITEMS[f.item].w ?? 1, h: ITEMS[f.item].h ?? 1, own: i }))];
    const all = objects.map(standObject);
    flats = all.filter(s => FLAT.has(s.object.type));
    solid = [...plants, ...all.filter(s => !FLAT.has(s.object.type))].sort((a, b) => a.y - b.y);
  }
  let plants = [], S = null;

  function setMap(id, state) {
    const from = performance.now();
    S = state;
    map = MAPS[id];
    theme = THEMES[map.theme] ?? THEMES.town;
    readTiles();
    if (!lost) { if (tiles) gl.deleteTexture(tiles); tiles = tileTexture(); }
    chunks.clear();
    still.clear();
    plants = plantMap();
    furnish(S);
    for (const l of [views, ghosts, parts, under, numbers, shouts, zoneViews]) l.clear ? l.clear() : (l.length = 0);
    later.length = 0;
    freely = true;
    camX = camY = -1000;
    times.map = performance.now() - from;
  }

  /* ---- People and monsters ---- */

  const views = new Map(), ghosts = [], keys = new WeakMap(), sexes = new Map(), tops = new Map();
  const lookKey = look => { let k = keys.get(look); if (!k) keys.set(look, k = JSON.stringify(look)); return k; };

  /** He dresses as his class does, with his own colour in the trimmings. */
  let dressed = { from: '', look: null };
  function lookOf(a) {
    if (a.kind === 'mob') return MONSTERS[a.type].look;
    if (a.kind !== 'player') return a.look;
    const from = `${a.job}|${JSON.stringify(a.look)}`;
    if (dressed.from !== from) {
      const c = CLASSES[a.job], own_ = a.look, plain = !c || c.tier === 0;
      dressed = { from, look: { ...own_, outfit: c?.look.outfit ?? own_.outfit, colour: plain ? own_.colour ?? c?.look.colour : c.look.colour, colour2: plain ? own_.colour2 ?? c?.look.colour2 : c.look.colour2 } };
    }
    return dressed.look;
  }
  function gearOf(a, slot) {
    const it = ITEMS[S.gear?.[a.equip?.[slot]]?.item];
    if (it) return { kind: it.weapon, ...it.look };
    if (slot === 'weapon' && a.kind === 'person') { const kind = CLASSES[a.job]?.weapons?.[0]; return kind ? { kind, colour: '#d6deea', colour2: '#c89a4a' } : null; }
    return null;
  }
  const maxHp = a => {
    if (a.kind === 'mob') return MONSTERS[a.type].hp;
    let t = tops.get(a.id);
    if (!t || t.at < time - 0.5 || t.at > time) tops.set(a.id, t = { at: time, hp: derive(S, a).maxHp });
    return t.hp;
  };
  const scaleOf = a => (a.kind === 'mob' ? MONSTERS[a.type].look.scale ?? 1 : a.look?.height ?? 1);
  const tallOf = a => (a.kind === 'mob' ? 0.35 + 0.95 * scaleOf(a) : 1.92 * scaleOf(a));

  /** What is on screen for an actor: he glides between the steps of the game and keeps his own rhythm. */
  function viewOf(a) {
    let v = views.get(a.id);
    if (!v) views.set(a.id, v = { id: a.id, x: a.x, y: a.y, toX: a.x, toY: a.y, vx: 0, vy: 0, walked: own(a.x * 5 | 0, a.y * 5 | 0) * 6, beat: Math.random() * 5, side: Math.random() < 0.5 ? 1 : 3, slot: null, struck: -9, hitAt: -9, seen: 0 });
    return v;
  }
  function glide(a, v, dt) {
    if (a.x !== v.toX || a.y !== v.toY) {
      v.toX = a.x; v.toY = a.y;
      const d = Math.hypot(a.x - v.x, a.y - v.y);
      if (d > 2.6 || v.seen < frame - 2) { v.x = a.x; v.y = a.y; } else { v.vx = (a.x - v.x) / 0.066; v.vy = (a.y - v.y) / 0.066; }
    }
    if (v.x !== v.toX || v.y !== v.toY) {
      const dx = v.vx * dt, dy = v.vy * dt, left = Math.hypot(v.toX - v.x, v.toY - v.y), go = Math.hypot(dx, dy);
      if (go >= left) { v.x = v.toX; v.y = v.toY; } else { v.x += dx; v.y += dy; }
      v.walked += Math.min(go, left) * (a.kind === 'mob' ? 3.4 : 4.4) / scaleOf(a);
    }
    if (a.dir === 1 || a.dir === 3) v.side = a.dir;
    v.beat += dt;
    v.seen = frame;
    v.actor = a;
  }

  const SEATS = new Set(['chair', 'bench', 'pew', 'toilet']), BEDS = new Set(['bed']), TUBS = new Set(['bath', 'hot-spring']);
  /** The piece of furniture an actor uses while he sits, sleeps or bathes. It is looked up once for each place he does it. */
  function seat(a, v, types) {
    const key = `${a.act}|${a.x}|${a.y}|${objects.length}`;
    if (v.seatKey !== key) {
      v.seatKey = key;
      let near = types === TUBS ? 3.5 : 1.7;
      v.seat = null;
      for (const o of objects) {
        if (!types.has(o.type)) continue;
        const w = o.w ?? 1, h = o.h ?? 1, d = Math.hypot(Math.max(o.x - a.x, 0, a.x - o.x - w), Math.max(o.y - a.y, 0, a.y - o.y - h));
        if (d < near) { near = d; v.seat = o; }
      }
    }
    return v.seat;
  }

  const BREATH = [0, 0, 1, 1, 0, 0, 1, 1, 0, 2, 1, 1], DAILY = new Set(['work', 'cook', 'fish', 'read', 'play', 'pray', 'bathe', 'guard']);
  const has = (a, id) => a.effects?.some(e => e.id === id);

  /** Chooses the pose, the frame and the place where it is drawn. */
  function pose(a, v) {
    const p = { pose: 'idle', frame: BREATH[Math.floor(v.beat * 2.4) % 12], dir: a.dir, x: v.x, y: v.y, foot: v.y, armed: false, lift: 0 }, now = S.clock;
    const swing = Math.max(0, (now - (a.hitAt ?? -9)) / 0.45), moving = v.x !== v.toX || v.y !== v.toY;
    const act = a.act === 'sleep' && has(a, 'stun') ? 'idle' : a.act;
    if (a.hp <= 0 || act === 'dead') { p.pose = 'dead'; p.frame = 0; } else if (has(a, 'freeze') || has(a, 'stone')) { p.frame = 0; } else if (a.cast || act === 'cast') { p.pose = 'cast'; p.frame = Math.floor(v.beat * 5) % 2; p.armed = true; } else if (act === 'hit' && swing < 1) { p.pose = 'hit'; p.frame = Math.min(2, Math.floor(swing * 3)); p.armed = true; } else if (time - v.struck < 0.22 && !moving) { p.pose = 'hurt'; p.frame = 0; } else if (moving || act === 'walk') { p.pose = 'walk'; p.frame = Math.floor(v.walked); p.armed = !!a.target; } else if (act === 'sit' || act === 'sleep' || act === 'bathe') {
      const o = seat(a, v, act === 'sit' ? SEATS : act === 'sleep' ? BEDS : TUBS);
      p.pose = act === 'sit' ? (o ? 'sit' : 'rest') : act === 'sleep' ? (o ? 'bed' : 'sleep') : 'bathe';
      if (o) {
        const w = o.w ?? 1, h = o.h ?? 1;
        // In a wide bed he takes the left side and leaves the other one free.
        p.x = w > 1 ? (act === 'sleep' ? (a === S.player ? o.x + 0.52 : o.x + w - 0.52) : clamp(v.x, o.x + 0.5, o.x + w - 0.5)) : o.x + w / 2;
        p.y = o.y + h - (act === 'sit' ? 0.2 : act === 'sleep' ? 0.12 : o.type === 'bath' ? 0.12 : h * 0.34);
        p.foot = o.y + h + 0.01;
        p.dir = o.type === 'pew' ? 2 : act === 'sit' ? o.dir ?? 0 : 0;
        p.on = o;
      }
    } else if (act === 'train' || act === 'farm') {
      const t = v.beat % 1.5;
      p.pose = t < 0.8 ? 'ready' : 'hit';
      p.frame = t < 0.8 ? 0 : Math.min(2, Math.floor((t - 0.8) / 0.18));
      p.armed = true;
      if (act === 'farm') p.tool = { kind: 'hoe', colour: '#c9d2dc', colour2: '#a8703f' };
    } else if (DAILY.has(act)) p.pose = act;
    else if (a.target && (a.kind !== 'person' || inParty(S, a))) { p.pose = 'ready'; p.frame = 0; p.armed = true; }
    if (a.kind === 'mob' && !['idle', 'walk', 'hit', 'cast', 'hurt', 'dead'].includes(p.pose)) p.pose = 'idle';
    return p;
  }

  function paintedPerson(a, v, p, must) {
    const look = lookOf(a), female = !!a.female, view = p.dir === 0 ? 0 : p.dir === 2 ? 2 : 1;
    const weapon = p.tool ?? (p.armed ? gearOf(a, 'weapon') : null), shield = p.armed && !p.tool ? (a.equip?.shield ? gearOf(a, 'shield') : null) : null;
    const frame_ = p.pose === 'walk' ? p.frame % 6 : p.frame;
    const key = `${lookKey(look)}${female ? 'f' : 'm'}${view}${p.pose}${frame_}${weapon ? `${weapon.kind}${weapon.colour}${weapon.colour2}` : ''}${shield ? shield.colour + shield.colour2 : ''}`;
    if (!sexes.has(look)) sexes.set(look, female);
    return figure(key, false, must, c => {
      const k = SIDE / 8 / 184;
      c.scale(k, k); c.translate(92, 160);
      paintPerson(c, look, { view, pose: p.pose, frame: frame_, weapon, shield, female });
    });
  }
  function paintedMob(type, p, must) {
    const { look, mood } = MONSTERS[type], big = (look.scale ?? 1) > 1.6, back = p.dir === 2, frame_ = p.pose === 'walk' ? p.frame % 4 : p.pose === 'idle' ? p.frame % 2 : p.pose === 'hit' ? p.frame : 0;
    return figure(`${type}|${p.pose}${frame_}${back ? 'b' : ''}`, big, must, c => {
      const k = SIDE / (big ? 4 : 8) / 168;
      c.scale(k, k); c.translate(84, 138);
      paintMonster(c, look, { pose: p.pose, frame: frame_, back, feral: mood === 'feral' });
    });
  }

  /** One actor with everything that belongs to his body. `alpha` below 1 for ghosts and the hidden. */
  function drawBody(a, v, p, alpha, sink = 0) {
    const mob = a.kind === 'mob', size = scaleOf(a), s = (mob ? paintedMob(a.type, p, false) : paintedPerson(a, v, p, false)) ?? (v.slot?.key === v.key && v.slot) ?? null;
    const slot = s || (mob ? paintedMob(a.type, p, true) : paintedPerson(a, v, p, true));
    v.slot = slot; v.key = slot.key; slot.used = frame;
    const half = (mob ? 84 : 92) / UNIT * size, up = (mob ? 54 : 68) / UNIT * size, mirror = (mob ? (p.dir === 0 || p.dir === 2 ? v.side : p.dir) === 3 : p.dir === 3) ? -1 : 1;
    const since = time - v.struck, flash = since < 0.09 && !calm.matches ? 0.7 : 0, kick = since < 0.16 ? Math.sin(since / 0.16 * Math.PI) * 0.12 : 0;
    let tint = [1, 1, 1];
    if (has(a, 'freeze')) tint = [0.62, 0.86, 1.35]; else if (has(a, 'poison')) tint = [0.84, 1.02, 0.72]; else if (has(a, 'burn')) tint = [1.15, 0.86, 0.72]; else if (has(a, 'curse')) tint = [0.76, 0.66, 0.92];
    const glow = mob && MONSTERS[a.type].look.extras?.includes('glow') ? 7 : a.kind === 'player' ? 3 : 2;
    add(slot.rect, p.x + kick * (v.from ?? 0), p.y - up - p.lift + sink, half * mirror, half, SPRITE, glow + flash, ...tint, alpha);
    if (glow === 7) pool(p.x, p.y - 0.5 * size, 2.2 * size, rgb(MONSTERS[a.type].look.colour2), 0.5);
  }

  /* ---- Effects ---- */

  const parts = [], under = [], numbers = [], later = [], shouts = new Map(), zoneViews = new Map();
  const after = (seconds, go) => later.push({ at: time + seconds, go });

  /** One moving speck: x and y on the ground, z above it, speeds in cells a second. */
  function part(bitName, x, y, z, o) {
    const to = o.under ? under : parts;
    if (to.length > MAX_PARTS) return;
    to.push({ bit: bitName, x, y, z, vx: 0, vy: 0, vz: 0, g: 0, t: 0, life: 0.6, from: 0.2, to: 0, wide: 1, turn: 0, spin: 0, mode: GLOW, colour: [1, 1, 1], a: 1, drag: 0, ...o });
  }
  function burst(bitName, x, y, z, n, colour, o = {}) {
    const { speed = 2.4, up = 2, spread = 6.283, turn = 0, ...more } = o;
    for (let i = 0; i < n; i++) {
      const t = turn + (Math.random() - 0.5) * spread, v = speed * any(0.45, 1);
      part(bitName, x, y, z, { vx: Math.cos(t) * v, vy: Math.sin(t) * v * 0.6, vz: any(0.3, 1) * up, g: 5, life: any(0.35, 0.7), from: any(0.12, 0.24), colour: Array.isArray(colour[0]) ? colour[i % colour.length] : colour, turn: Math.random() * 6, spin: any(-5, 5), ...more });
    }
  }
  const wave = (x, y, from, to, colour, o = {}) => part('ring', x, y, 0, { under: true, from, to, life: 0.45, colour, line: 0.18, ...o });
  const beam = (x, y, half, colour, life = 0.6, a = 1) => part('beam', x, y, 0, { from: half, to: half * 0.5, tall: 3.4, life, colour, a, mode: BEAM });
  const bolt = (x, y, colour, a = 1) => { part('bolt', x, y, 0, { from: 0.75, to: 0.75, tall: 3.2, life: 0.24, colour, a, mode: BOLT, turn: 0, number: Math.random() }); };

  const where = id => { const v = views.get(id) ?? ghosts.find(g => g.v.id === id)?.v; return v ? { x: v.x, y: v.y, z: v.actor ? tallOf(v.actor) * 0.5 : 0.8, v } : null; };

  /** What an element looks like when it lands. `power` 1 is one hit, 2 fills a wide area. */
  function strike(el, x, y, z = 0.7, power = 1) {
    const [bright, deep, bitName] = ELEMENTS[el] ?? ELEMENTS.neutral, a = rgb(bright), b = rgb(deep), n = Math.round(9 * power);
    if (!calm.matches || el === 'neutral') part('dot', x, y, z, { from: 0.7 * power, to: 1.1 * power, life: 0.18, colour: b, a: 0.8 });
    if (el === 'fire') {
      burst('ember', x, y, z, n, [a, b], { up: 3, speed: 1.8, g: -1.5, spin: 1, turn: 0, from: 0.24 * power });
      part('burst', x, y, z, { from: 0.35 * power, to: 0.9 * power, life: 0.2, colour: b });
      wave(x, y, 0.2, 0.9 * power, b, { fill: 0.35, line: 0.3 });
    } else if (el === 'water') {
      burst('shard', x, y, z, n - 2, a, { mode: INKED, up: 3.2, speed: 2.2, g: 9, from: 0.2 * power, to: 0.08 });
      burst('dot', x, y, z, 6, b, { up: 2, speed: 2 });
      wave(x, y, 0.15, 0.85 * power, b, { fill: 0.25 });
    } else if (el === 'wind') {
      bolt(x, y, b);
      burst('spark', x, y, 0.2, n, a, { up: 2.5, speed: 3.4, life: 0.3 });
      wave(x, y, 0.2, 0.9 * power, b);
    } else if (el === 'earth') {
      for (let i = 0; i < 3 * power; i++) part('spike', x + any(-0.45, 0.45) * power, y + any(-0.2, 0.25) * power, 0.35, { mode: INKED, from: 0.42, to: 0.5, life: 0.55, wide: 1.3, rise: true });
      burst('rock', x, y, 0.2, n - 3, [1, 1, 1], { mode: INKED, up: 4, speed: 2, g: 11, from: 0.15, to: 0.09 });
      burst('puff', x, y, 0, 4, a, { mode: INKED, up: 0.6, speed: 1.2, g: 0, from: 0.3, to: 0.6, a: 0.5 });
    } else if (el === 'poison') {
      burst('bubble', x, y, z * 0.6, n, [a, b], { mode: INKED, up: 1.8, speed: 1.3, g: -0.6, life: 0.8, a: 0.85, spin: 0 });
      part('puff', x, y, z, { mode: INKED, from: 0.4, to: 1 * power, life: 0.6, colour: b, a: 0.55 });
    } else if (el === 'holy') {
      beam(x, y, 0.55 * power, b, 0.55);
      part('cross', x, y, z + 0.5, { from: 0.7 * power, to: 0.9 * power, life: 0.45, colour: a });
      burst('spark', x, y, z, n, [a, b], { up: 2.6, speed: 1.6, g: -0.5, spin: 0 });
      wave(x, y, 0.2, 1 * power, b, { fill: 0.4 });
    } else if (el === 'shadow') {
      part('puff', x, y, z, { mode: INKED, from: 1.1 * power, to: 0.25, life: 0.5, colour: [0.2, 0.07, 0.34], a: 0.85, spin: 5 });
      burst('wisp', x, y, z, n - 2, a, { up: 1.6, speed: 1.8, g: -1 });
      wave(x, y, 1 * power, 0.2, b, { glow: 0, a: 0.8 });
    } else if (el === 'ghost') {
      for (const k of [0.6, 1]) wave(x, y, 0.1, k * power, a, { life: 0.35 + k * 0.25, line: 0.1 });
      burst('wisp', x, y, z, n, [a, b], { up: 1.4, speed: 2.4, g: -0.8, spin: 2, from: 0.26 });
    } else if (el === 'undead') {
      part('skull', x, y, z + 0.3, { mode: INKED, from: 0.4, to: 0.62 * power, life: 0.6, colour: a, a: 0.9, vz: 0.6 });
      burst('puff', x, y, z * 0.5, 6, b, { mode: INKED, up: 1.2, speed: 1, g: -0.4, to: 0.5, a: 0.6 });
    } else burst('spark', x, y, z, n - 2, [a, b], { up: 2, speed: 3, life: 0.3 });
  }

  /** Something that flies from one place to another and then does `land`. */
  function shoot(from, to, kind, colour, seconds, land) {
    const dx = to.x - from.x, dy = to.y - to.z - (from.y - from.z);
    part(kind, from.x, from.y, from.z, { vx: dx / seconds, vy: (to.y - from.y) / seconds, vz: (to.z - from.z) / seconds, life: seconds, from: kind === 'arrow' ? 0.42 : 0.3, to: kind === 'arrow' ? 0.42 : 0.36, mode: kind === 'arrow' || kind === 'shard' ? INKED : GLOW, colour,
      turn: Math.atan2(dy, dx) + (kind === 'arrow' ? 0 : Math.PI / 2), a: 1, steady: true, trail: kind === 'arrow' ? null : colour });
    after(seconds, land);
  }
  const FLIGHT = { fire: 'ember', water: 'shard', wind: 'spark', earth: 'rock', poison: 'bubble', holy: 'cross', shadow: 'puff', ghost: 'wisp', undead: 'skull', neutral: 'dot' };

  function playSkill(e) {
    const k = SKILLS[e.skill];
    if (!k) return;
    const from = where(e.from), at = (e.at && where(e.at)) || { x: e.x, y: e.y, z: 0.6 }, el = k.element ?? 'neutral', colour = rgb(k.look?.colour ?? '#ffe08a'), pair = ELEMENTS[el].slice(0, 2).map(rgb), tone = k.element ? pair[1] : colour;
    const area = k.area || 0, a = from?.v.actor;
    if (a && inParty(S, a) && k.type !== 'passive' && !(from.v.said > time - 0.4)) { from.v.said = time; shouts.set(e.from, { t: 0, life: 1.1, say: `${k.name}!`, kind: 'shout', colour: k.look?.colour }); }
    const icon = o => part(null, o.x, o.y, o.z * 2 + 0.35, { icon: { ...k.look, colour2: '#fff3c8' }, mode: INKED, from: 0.2, to: 0.36, vz: 0.7, life: 0.8, spin: 0 });
    const far = from && e.at && e.at !== e.from && Math.hypot(at.x - from.x, at.y - from.y) > 2.3;
    if (k.type === 'attack') {
      if (area && !far) {
        wave(at.x, at.y, 0.3, area + 0.4, tone, { life: 0.5, line: 0.22, fill: 0.3, flat: 1 });
        for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283; after(0.03 * i, () => strike(el, at.x + Math.cos(t) * area * 0.7, at.y + Math.sin(t) * area * 0.7, 0.3, 0.8)); }
        if (from) part('slash', from.x, from.y, 0.8, { from: 0.9, to: 1.5, life: 0.26, colour: tone, spin: 14, turn: Math.random() * 6 });
        jolt(0.12);
      } else if (far) {
        const kind = k.weapons?.includes('bow') || k.look?.shape === 'arrow' ? 'arrow' : FLIGHT[el];
        shoot(from, at, kind, kind === 'arrow' ? [1, 1, 1] : tone, 0.13, () => { strike(el, at.x, at.y, at.z, 1); if (area) wave(at.x, at.y, 0.2, area + 0.4, tone, { fill: 0.3, flat: 1 }); });
      } else {
        const side = from && from.x > at.x ? -1 : 1;
        for (const i of [0, 1]) after(i * 0.07, () => part('slash', at.x, at.y, at.z, { from: 0.75, to: 1.15, life: 0.2, colour: i ? tone : rgb('#ffffff'), turn: side * (0.7 - i * 1.7), spin: side * 3 }));
        strike(el, at.x, at.y, at.z, 1.1);
      }
    } else if (k.type === 'magic') {
      const spots = area ? Array.from({ length: 4 + area * 2 }, (_, i) => { const t = i * 2.4, r = Math.sqrt(i / (4 + area * 2)) * (area + 0.3); return [at.x + Math.cos(t) * r, at.y + Math.sin(t) * r, i * 0.05]; }) : [[at.x, at.y, 0]];
      if (area) wave(at.x, at.y, 0.4, area + 0.5, tone, { life: 0.6, fill: 0.3, flat: 1 });
      if (area || e.from === e.at) for (const [x, y, wait] of spots) after(wait, () => strike(el, x, y, 0.4, 1));
      else if (el === 'fire' || el === 'water') for (let i = 0; i < 3; i++) after(i * 0.08, () => { const x = at.x + any(-0.3, 0.3); shoot({ x: x - 0.7, y: at.y, z: 3.4 }, { x, y: at.y, z: at.z }, FLIGHT[el], el === 'fire' ? tone : [1, 1, 1], 0.16, () => strike(el, x, at.y, at.z, i === 2 ? 1.3 : 0.8)); });
      else if (far && (el === 'ghost' || el === 'neutral' || el === 'shadow' || el === 'poison')) for (let i = 0; i < 3; i++) after(i * 0.07, () => shoot({ ...from, z: from.z + 0.5 }, at, FLIGHT[el], tone, 0.2, () => strike(el, at.x, at.y, at.z, 0.9)));
      else strike(el, at.x, at.y, at.z, 1.4);
    } else if (k.type === 'heal') {
      const c = k.element === 'holy' ? rgb('#fff0a8') : rgb('#a8f5a0');
      beam(at.x, at.y, 0.5, c, 0.8, 0.7);
      for (let i = 0; i < 14; i++) after(i * 0.03, () => part(i % 3 ? 'spark' : 'cross', at.x + any(-0.5, 0.5), at.y + any(-0.15, 0.2), any(0, 0.6), { vz: any(1, 2), life: 0.8, from: 0.16, colour: i % 2 ? c : rgb('#ffffff'), spin: 0 }));
      wave(at.x, at.y, 0.7, 0.2, c, { life: 0.6 });
    } else if (k.type === 'buff' || k.type === 'toggle') {
      wave(at.x, at.y, 0.25, 0.95, tone, { life: 0.6, fill: 0.3 });
      for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283; after(i * 0.025, () => part('spark', at.x + Math.cos(t) * 0.55, at.y + Math.sin(t) * 0.3, 0, { vz: 2.1, life: 0.75, from: 0.17, colour: i % 2 ? tone : [1, 1, 0.9], spin: 0 })); }
      icon(at);
    } else if (k.type === 'debuff') {
      wave(at.x, at.y, 1.1, 0.25, tone, { life: 0.5 });
      burst('puff', at.x, at.y, at.z * 2, 6, tone, { mode: INKED, up: -1.4, speed: 0.7, g: 0, a: 0.6, to: 0.45 });
      icon(at);
    } else if (k.type === 'ground') {
      const zone = zoneOf(k.id, 1);
      if (zone?.trap || zone?.rain || !zone) strike(el, at.x, at.y, 0.4, clamp(area * 0.7, 1, 2.4)); else wave(at.x, at.y, 0.3, area + 0.5, tone, { life: 0.7, fill: 0.35, flat: 1 });
      if (zone?.rain) { shoot({ x: at.x - 1.6, y: at.y, z: 5 }, { ...at, z: 0.1 }, FLIGHT[el], tone, 0.18, () => { strike(el, at.x, at.y, 0.3, 2); jolt(0.1); }); }
    } else {
      wave(at.x, at.y, 0.3, 1.1, tone, { life: 0.5, fill: 0.4 });
      burst('puff', at.x, at.y, 0.4, 8, [1, 1, 1], { mode: INKED, speed: 1.4, up: 1, g: 0, to: 0.5, a: 0.7 });
      if (from) beam(from.x, from.y, 0.45, tone, 0.5, 0.8);
    }
  }
  const jolt = n => { if (!calm.matches) shake = Math.max(shake, n); };

  function pop(at, say, colour, o = {}) { numbers.push({ x: at.x, y: at.y - at.z * 1.7, say: String(say), colour, t: 0, wait: 0, size: 1, side: Math.random() < 0.5 ? -1 : 1, kind: 'jump', ...o }); }

  function play(e) {
    if (e.t === 'hit') {
      const at = where(e.at), from = e.from && where(e.from), mine = at?.v.actor && inParty(S, at.v.actor);
      if (!at) return;
      if (e.miss) return pop(at, 'miss', rgb(mine ? '#ffb0a0' : '#dfe6ff'), { kind: 'rise', size: 0.8 });
      at.v.struck = time;
      at.v.from = from ? Math.sign(at.x - from.x) : 0;
      const hits = Math.min(e.hits ?? 1, 10), colour = rgb(at.v.id === S.player.id ? '#ff4a3a' : mine ? '#ff8f6a' : '#ffffff'), far = from && Math.hypot(at.x - from.x, at.y - from.y) > 2.3, shooter = from?.v.actor;
      const land = () => {
        if (e.crit) { part('burst', at.x, at.y, at.z, { from: 0.7, to: 1.25, life: 0.22, colour: rgb('#ffb03a'), turn: Math.random() }); jolt(0.09); }
        if ((e.el ?? 'neutral') === 'neutral') { part('slash', at.x, at.y, at.z, { from: 0.55, to: 0.85, life: 0.16, colour: [1, 1, 1], turn: any(-1, 1) + (at.v.from < 0 ? 2.6 : 0), a: 0.85 }); burst('spark', at.x, at.y, at.z, 5, rgb('#ffe9a8'), { life: 0.25, speed: 2.6 }); } else burst(ELEMENTS[e.el][2], at.x, at.y, at.z, 5, rgb(ELEMENTS[e.el][0]), { mode: ['shard', 'rock'].includes(ELEMENTS[e.el][2]) ? INKED : GLOW });
      };
      if (far && shooter?.act === 'hit' && (e.el ?? 'neutral') === 'neutral') shoot(from, at, shooter.kind === 'mob' ? 'dot' : gearOf(shooter, 'weapon')?.kind === 'bow' ? 'arrow' : 'spark', [1, 1, 1], 0.1, land); else land();
      if (hits > 1) {
        for (let i = 0; i < hits; i++) pop(at, Math.max(1, Math.round(e.n / hits)), colour, { wait: i * 0.09, side: 1 });
        pop(at, e.n, rgb('#ffd84a'), { wait: hits * 0.09, size: 1.35, kind: 'rise' });
      } else pop(at, e.n, e.crit ? rgb('#ffe14a') : colour, { size: e.crit ? 1.4 : 1, crit: e.crit });
    } else if (e.t === 'heal') {
      const at = where(e.at);
      if (!at) return;
      if (e.n) pop(at, e.n, rgb('#7df06a'), { kind: 'rise' });
      if (e.sp) pop(at, e.sp, rgb('#7ab8ff'), { kind: 'rise', wait: e.n ? 0.15 : 0, size: 0.9 });
    } else if (e.t === 'die') {
      const at = where(e.at);
      if (!at) return;
      if (at.v.actor?.kind === 'mob') { ghosts.push({ v: at.v, a: { ...at.v.actor, hp: 0 }, t: 0 }); views.delete(e.at); }
      burst('puff', at.x, at.y, 0.2, 6, [1, 1, 1], { mode: INKED, speed: 1.2, up: 0.8, g: 0, to: 0.5, a: 0.6 });
    } else if (e.t === 'cast') {
      const at = where(e.who);
      if (e.broken && at) { burst('dot', at.x, at.y, 1, 8, rgb('#c0c8e0')); pop(at, 'broken', rgb('#c8d0e8'), { kind: 'rise', size: 0.7 }); }
    } else if (e.t === 'skill') playSkill(e);
    else if (e.t === 'level' || e.t === 'job') {
      const at = where(e.who), up = e.t === 'level', c = rgb(up ? '#ffd45a' : '#8fb8ff');
      if (!at) return;
      beam(at.x, at.y, 0.95, c, 1.7, 0.5);
      for (const i of [0, 1, 2]) after(i * 0.22, () => wave(at.x, at.y, 0.3, 1.7, c, { life: 0.8, fill: 0.25 }));
      for (let i = 0; i < 34; i++) { const t = i * 0.9; after(i * 0.035, () => part(i % 3 ? 'spark' : 'feather', at.x + Math.cos(t) * 0.7, at.y + Math.sin(t) * 0.35, 0, { vz: any(1.6, 2.6), vx: -Math.sin(t) * 0.8, life: 1.1, from: i % 3 ? 0.18 : 0.24, to: 0.06, colour: i % 2 ? c : [1, 1, 0.92], spin: i % 3 ? 0 : 2 })); }
      pop({ ...at, z: 1.25 }, up ? 'LEVEL UP!' : 'JOB UP!', c, { kind: 'banner', size: 1 });
    } else if (e.t === 'effect') {
      const at = where(e.at);
      if (at && SIGN_NAMES.includes(e.id)) part(null, at.x, at.y, at.z * 2 + 0.3, { sign: e.id, mode: INKED, from: 0.18, to: 0.34, vz: 0.5, life: 0.7 });
    } else if (e.t === 'pickup') {
      const p = where(S.player.id), it = ITEMS[e.item];
      if (p && it?.look) part(null, p.x, p.y, 2.1, { icon: it.look, mode: INKED, from: 0.3, to: 0.24, vz: 0.6, life: 0.9 });
    } else if (e.t === 'say') shouts.set(e.who, { t: 0, life: clamp(1.8 + e.text.length * 0.05, 2.4, 7), say: e.text, kind: 'bubble' });
    else if (e.t === 'emote') shouts.set(e.who + ':e', { t: 0, life: 1.9, emote: EMOTES[e.e] ?? e.e });
    else if (e.t === 'rel') {
      const at = where(e.who);
      if (!at) return;
      const good = (e.love || 0) + (e.friend || 0) >= 0, name = e.love > 0 ? 'heart' : good ? 'star' : 'broken';
      for (let i = 0; i < 6; i++) after(i * 0.09, () => part(i % 2 ? 'spark' : null, at.x + any(-0.55, 0.55), at.y, at.z + any(0.2, 1), { ...(i % 2 ? { colour: rgb(e.love > 0 ? '#ff8fb4' : good ? '#ffe27a' : '#8f98b8') } : { sign: name, mode: INKED }), from: 0.16, to: 0.24, vz: good ? 0.9 : -0.5, life: 1 }));
    }
  }

  function drawPart(p, dt) {
    p.t += dt;
    const t = p.t / p.life;
    if (t >= 1) return false;
    p.vz -= p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.turn += p.spin * dt;
    if (p.z < 0 && p.g > 6) { p.z = 0; p.vz *= -0.4; p.vx *= 0.6; p.vy *= 0.6; }
    const s = lerp(p.from, p.to, p.steady ? t : 1 - (1 - t) * (1 - t)), a = p.a * (p.steady ? 1 : Math.min(1, (1 - t) * 2.2)), [r, g, b] = p.colour;
    if (p.trail && !calm.matches) part('dot', p.x, p.y, p.z, { from: 0.26, to: 0.05, life: 0.22, colour: p.trail, a: 0.6 });
    if (p.bit === 'ring') ring(p.x, p.y, Math.max(0.05, s), p.line, p.colour, a, { fill: p.fill ?? 0, glow: p.glow ?? 1, flat: p.flat ?? 0.6 });
    else if (p.mode === BEAM) add(NONE, p.x, p.y - p.tall + 0.12, s, p.tall, BEAM, own(p.x * 7 | 0, p.y * 7 | 0), r, g, b, a);
    else if (p.mode === BOLT) add(NONE, p.x, p.y - p.tall, s, p.tall, BOLT, p.number + Math.floor(p.t * 20) * 0.13, r, g, b, a);
    else {
      const rect = p.icon ? iconBit(p.icon) : p.sign ? sign(p.sign) : bit(p.bit), up = p.rise ? Math.min(1, t * 6) : 1;
      add(rect, p.x, p.y - p.z * up, s, s * p.wide * up, p.mode, 0, r, g, b, a, Math.cos(p.rise ? 0 : p.turn), Math.sin(p.rise ? 0 : p.turn));
    }
    if (p.mode !== INKED && s > 0.5 && lampCount < MAX_POOLS - 60) pool(p.x, p.y, s * 2.4, p.colour, a * gloom);
    return true;
  }
  function sweep(all, dt) {
    let n = 0;
    for (let i = 0; i < all.length; i++) if (drawPart(all[i], dt)) all[n++] = all[i];
    all.length = n;
  }

  /** The old way: a number jumps out of the body, falls in an arc and fades. */
  function drawNumbers(dt) {
    let n = 0;
    const px = 1 / zoom;
    for (const m of numbers) {
      if ((m.wait -= dt) > 0) { numbers[n++] = m; continue; }
      m.t += dt;
      const life = m.kind === 'banner' ? 1.9 : m.kind === 'rise' ? 1.1 : 0.95, t = m.t / life;
      if (t >= 1) continue;
      numbers[n++] = m;
      const grow = m.kind === 'jump' ? lerp(1.5, 0.72, Math.min(1, t * 1.6)) : m.kind === 'banner' ? Math.min(1, 0.3 + t * 8) : lerp(1.25, 1, Math.min(1, t * 5));
      const h = 15 * px * m.size * grow * (m.kind === 'banner' ? 1.25 : 1), a = Math.min(1, (1 - t) * 3), [r, g, b] = m.colour;
      const x = m.x + (m.kind === 'jump' ? m.side * t * 1.05 : 0), y = m.y - (m.kind === 'jump' ? 1.5 * Math.sin(Math.min(1, t * 1.15) * 2.75) * 0.75 : m.kind === 'banner' ? 0.5 + t * 0.5 : t * 1.05);
      if (m.crit) add(bit('burst'), x, y, h * 2.5, h * 1.9, INKED, 0, 0.92, 0.2, 0.12, a, Math.cos(0.2), Math.sin(0.2));
      if (/^\d+$/.test(m.say)) {
        const step = h * 0.98, start = x - (m.say.length - 1) * step / 2;
        for (let i = 0; i < m.say.length; i++) add(digit(m.say[i]), start + i * step, y, h * 0.71, h, INKED, 0, r, g, b, a);
      } else { const w = word(m.say); add(w, x, y, h * w.wide / w.high * 1.15, h * 1.15, INKED, 0, r, g, b, a); }
    }
    numbers.length = n;
  }

  /* ---- Ground that burns, freezes, heals or waits for a foot ---- */

  const zones = new Map();
  function zoneOf(id, lv) {
    const key = id + lv;
    if (!zones.has(key)) { let z = null; try { z = SKILLS[id].fx?.(lv).zone ?? null; } catch { /* a skill with nothing on the ground */ } zones.set(key, z); }
    return zones.get(key);
  }
  /** Draws the flat part now and gives back what stands up, to be sorted with everybody else. */
  function drawZone(z, dt, standing) {
    const k = SKILLS[z.skill], f = zoneOf(z.skill, z.lv);
    if (!f || !inView(z.x, z.y, z.area + 4)) return;
    const el = k.element ?? 'neutral', colour = rgb(k.element ? ELEMENTS[el][1] : k.look.colour), r = Math.max(0.6, z.area + 0.5), late = clamp((z.until - S.clock) * 2, 0, 1), beat = Math.sin(time * 2.4) * 0.5 + 0.5;
    if (f.follow) {
      const o = where(z.owner);
      if (o) standing.push({ y: o.y + 0.02, go() { const s = figure('falcon' + Math.floor(time * 5) % 2, false, true, c => { const q = SIDE / 8 / 168; c.scale(q, q); c.translate(84, 138); paintMonster(c, { body: 'bird', colour: '#8f6844', colour2: '#f4e4c0' }, { pose: 'walk', frame: Math.floor(time * 5) % 2 }); }); add(s.rect, o.x + 0.75 + Math.sin(time) * 0.12, o.y - 2.1 + Math.sin(time * 3) * 0.1, 0.72, 0.72, SPRITE, 2); } });
      return;
    }
    if (f.trap || f.single) {
      ring(z.x, z.y, 0.5, 0.14, colour, 0.7 * late, { dashes: 6 });
      if (z.skill in { thornvine: 1, 'bomb-sprout': 1 }) standing.push({ y: z.y + 0.2, go() { const s = figure(z.skill + Math.floor(time * 3) % 2, false, true, c => { const q = SIDE / 8 / 168; c.scale(q, q); c.translate(84, 138); paintMonster(c, { body: 'plant', colour: '#6fae4c', colour2: k.look.colour }, { frame: Math.floor(time * 3) % 2 }); }); add(s.rect, z.x, z.y + 0.2 - 0.6, 0.95, 0.95, SPRITE, 2, 1, 1, 1, late); } });
      else add(iconBit({ ...k.look, colour2: '#7a5a48' }), z.x, z.y - 0.06, 0.32, 0.26, INKED, 0, 1, 1, 1, 0.92 * late);
      return;
    }
    pool(z.x, z.y, r * 1.5, colour, 0.35 * late);
    // Areas are true circles in the rules, so they are drawn round: what looks inside is inside.
    if (!f.wall) ring(z.x, z.y, r, 0.13 / r, colour, (0.6 + 0.3 * beat) * late, { fill: f.guard ? 0.16 : 0.42, flat: 1 });
    const spots = Math.min(16, Math.round(r * r * 2.4) + 2), spot = i => { const t = i * 2.4 + z.id, d = Math.sqrt((i + 0.4) / spots) * (r - 0.25); return [z.x + Math.cos(t) * d, z.y + Math.sin(t) * d]; };
    if (f.wall) for (let i = 0; i < Math.max(3, spots); i++) { const [x, y] = spot(i); standing.push({ y, go() { add(bit('shard'), x, y - 0.5, 0.34, 0.72, SPRITE, 7, 1, 1, 1, late); } }); } else if (el === 'fire') for (let i = 0; i < spots; i++) { const [x, y] = spot(i), low = f.buff ? 0.5 : 1; standing.push({ y, go() { flame(x, y + 0.06, 0.34 * low + 0.1, (0.5 + 0.2 * own(i, z.id | 0)) * low, rgb('#ff8a2a'), late, i * 0.37); } }); } else {
      const c = circle(Math.floor(time * 9) % 12);
      if (f.heal || f.vs || f.guard || f.buff) add(c, z.x, z.y, r * 0.97, r * 0.97, GLOW, 0, ...colour, 0.6 * late);
      const each = { water: 'flake', holy: 'cross', wind: 'spark', poison: 'bubble', earth: 'rock', neutral: 'spark' }[el] ?? 'wisp';
      if (Math.random() < dt * r * 7) { const [x, y] = spot(Math.floor(Math.random() * spots)); const falls = z.skill === 'blizzard' || z.skill === 'arrow-rain'; part(falls && z.skill === 'arrow-rain' ? 'arrow' : each, x, y, falls ? 2.6 : 0.05, { vz: falls ? -5 : any(0.5, 1.4), life: falls ? 0.5 : 1, from: 0.2, to: 0.12, colour: rgb(ELEMENTS[el][0]), turn: falls ? Math.PI / 2 : 0, mode: each === 'rock' || z.skill === 'arrow-rain' ? INKED : GLOW }); }
      if (el === 'poison' || z.skill === 'smoke-bomb') { if (Math.random() < dt * r * 3) { const [x, y] = spot(Math.floor(Math.random() * spots)); part('puff', x, y, 0.2, { mode: INKED, colour: rgb('#9a6ad0'), from: 0.4, to: 0.9, life: 1.6, a: 0.42, vz: 0.2 }); } }
    }
  }

  /* ---- The air of a place ---- */

  function weather(dt, night) {
    if (calm.matches || Math.random() > dt * (theme.sky === 'snow' ? 34 : 9)) return;
    const kind = night > 0.6 && ['petal', 'leaf'].includes(theme.sky) ? 'firefly' : theme.sky, x = camX + any(-1.1, 1.1) * halfW, y = camY + any(-1, 1.2) * halfH;
    if (kind === 'petal') part('petal', x, y, 2.5, { mode: INKED, colour: rgb(Math.random() < 0.6 ? '#ffc4d8' : '#fff4d8'), vx: any(0.4, 1), vz: -0.45, life: 5, from: 0.1, to: 0.09, spin: any(1, 3), a: 0.9 });
    else if (kind === 'leaf') part('petal', x, y, 2.5, { mode: INKED, colour: rgb(theme === THEMES.ruins ? '#e0a040' : '#9cc85a'), vx: any(0.2, 0.8), vz: -0.5, life: 4.6, from: 0.13, to: 0.12, spin: any(1, 3), a: 0.9 });
    else if (kind === 'snow') part('dot', x, y, 3, { mode: INKED, colour: [1, 1, 1], vx: any(-0.7, 0.1), vz: -1.1, life: 2.7, from: any(0.07, 0.14), to: 0.08, a: 0.95 });
    else if (kind === 'firefly' && night > 0.3) part('dot', x, y, any(0.3, 1.4), { colour: rgb('#dcff7a'), vx: any(-0.3, 0.3), vz: any(-0.1, 0.2), life: 3, from: 0.05, to: 0.16 });
    else if (kind === 'dust') part('dot', x, y, any(0.2, 2), { colour: rgb('#ffe9c0'), vx: any(0.05, 0.3), vz: 0.05, life: 3.5, from: 0.03, to: 0.07, a: 0.45 });
    else if (kind === 'ember') part('dot', x, y, 0, { colour: rgb('#ff7a4a'), vx: any(-0.2, 0.2), vz: any(0.3, 0.7), life: 3, from: 0.08, to: 0.03 });
  }

  /* ---- Drawing ---- */

  /** Fires, windows, steam: what an object adds to its painting. */
  function drawLights(s, night, dt) {
    const o = s.it, flick = calm.matches ? 1 : 0.92 + 0.08 * Math.sin(time * 9 + s.x * 3) * Math.sin(time * 5.3 + s.y);
    for (const l of s.rect?.lights ?? []) {
      const x = o.x + l.x / UNIT, y = o.y + o.h + l.y / UNIT, dark = theme.deep || theme.inside ? Math.max(night, 0.55) : night;
      if (l.kind === 'window') {
        if (night > 0.05) { box(x, y, (l.w ?? 8) / UNIT, (l.h ?? 10) / UNIT, rgb('#ffa53a'), 0.4 * night, 1); pool(x, y + 1.2, 1.9, rgb('#ffa850'), 0.26 * night); }
      } else if (l.kind === 'lamp') { pool(x, o.y + o.h, (l.r ?? 4) * 1.15, rgb(l.colour ?? '#ffbe6a'), 0.62 * dark * flick); if (dark > 0.1) halo(x, y, 0.55, rgb('#ffc870'), 0.6 * dark); } else if (l.kind === 'fire') {
        const n = (l.size ?? 16) / UNIT;
        flame(x, y, n * 0.75, n * 1.05, rgb(l.colour ?? '#ff8a2a'), 1);
        pool(x, y + 0.4, (l.r ?? 4) * 1.1, rgb(l.colour ?? '#ff9c4a'), (0.12 + 0.6 * dark) * flick);
        if (Math.random() < dt * 2.5) part('dot', x, y + 0.3, 0.6, { vz: any(0.7, 1.3), vx: any(-0.2, 0.2), life: 0.9, from: 0.06, to: 0.02, colour: rgb('#ffb04a') });
      } else if (l.kind === 'magic') { pool(x, y + 0.3, l.r ?? 3, rgb(l.colour ?? '#8fd8ff'), 0.1 + 0.55 * dark); halo(x, y, 0.5 + 0.06 * Math.sin(time * 2 + s.x), rgb(l.colour ?? '#8fd8ff'), 0.7); if (Math.random() < dt * 2) part('spark', x + any(-0.4, 0.4), y + 0.4, 0.4, { vz: 0.8, life: 1, from: 0.1, colour: rgb(l.colour ?? '#8fd8ff') }); } else if (Math.random() < dt * (l.kind === 'water' ? 16 : 1.6)) {
        if (l.kind === 'water') part('dot', x, y + 0.7, 0.7, { mode: INKED, vx: any(-0.9, 0.9), vy: any(-0.2, 0.4), vz: any(0.8, 1.6), g: 4.5, life: 0.7, from: 0.08, to: 0.05, colour: rgb('#dff8ff'), a: 0.9 });
        else part('puff', x, y, 0, { mode: INKED, vx: any(0.05, 0.25), vz: l.kind === 'smoke' ? 0.75 : 0.45, life: 2.6, from: 0.16, to: 0.5, a: 0.4, colour: l.kind === 'smoke' ? [0.86, 0.84, 0.88] : [1, 1, 1], spin: 0.3 });
      }
    }
  }

  function drawStill(s, night, dt, hero) {
    if (Math.abs(s.cx - camX) > halfW + s.hw + (s.wideAs ?? 0) || s.cy - s.hh > camY + halfH + 0.2) return;
    if (s.crop !== undefined) grow(s);
    const r = rectOf(s);
    let want = 1;
    if (s.tall && hero && hero.y < s.y - 0.05) {
      const x0 = s.object ? s.object.x - 0.2 : s.x - 0.85, x1 = s.object ? s.object.x + s.wideAs + 0.2 : s.x + 0.85;
      if (hero.x > x0 && hero.x < x1 && hero.y - 0.3 > s.cy - s.hh + (s.object ? 0.3 : 0.1)) want = s.object ? 0.42 : 0.36;
    }
    s.fade += (want - s.fade) * Math.min(1, dt * 9);
    if (s.fade > 0.995) s.fade = 1;
    add(r, s.cx, s.cy, s.hw * s.flip, s.hh, s.mode, s.mode === TREE ? (calm.matches ? 0 : s.sway) : 0, s.tone, s.tone, s.tone, s.fade);
    if (s.object) drawLights(s, night, dt);
    if (s.glow) { pool(s.x, s.y - 0.3, 3, s.glow, 0.75); halo(s.x, s.y - 0.5, 0.8, s.glow, 0.35 + 0.1 * Math.sin(time * 1.6 + s.x)); }
  }
  /** A bed of earth shows what grows in it; the first look at the garden decides the painting. */
  function grow(s) {
    const p = S.life?.garden && plantAt(S, map.id, s.object.x, s.object.y), stage = !p ? 0 : p.ripe ? 4 : 1 + Math.min(2, Math.floor(p.share * 3)), mark = `${p?.crop}${stage}`;
    if (s.crop === mark) return;
    s.crop = mark;
    Object.assign(s.it, { stage, fruit: ITEMS[p?.crop]?.look.colour });
    s.key = 'object:' + objectKey(s.it);
    s.rect = null;
  }

  function drawBar(x, y, half, share, colour) {
    const px = 1 / zoom;
    box(x, y, half + 1.6 * px, 3.8 * px, [0.14, 0.07, 0.12], 0.9);
    box(x, y, half, 2.3 * px, [0.36, 0.3, 0.34], 1);
    const w = half * clamp(share, 0, 1);
    box(x - half + w, y, w, 2.3 * px, colour, 1);
    box(x - half + w, y - 1.2 * px, w, 0.8 * px, [1, 1, 1], 0.35);
  }

  function drawPortals(night) {
    for (const p of map.portals) {
      const x = p.x + p.w / 2, y = p.y + p.h / 2, door = objects.some(o => o.door && o.door.x === p.x && o.door.y === p.y), inside = theme.inside;
      if (!inView(x, y, 6)) continue;
      const c = rgb('#8fdcff'), beat = 0.5 + 0.5 * Math.sin(time * 3), near = Math.hypot(S.player.x - x, S.player.y - y);
      if (door || inside) {
        ring(x, y + (door ? 0.42 : 0), 0.42 + p.w * 0.1, 0.16, rgb('#fff0b0'), 0.55 + 0.35 * beat, { dashes: 0, fill: 0.35 });
        add(bit('point'), x, y - (door ? 0.05 : 0.5) + 0.12 * beat, 0.17, 0.17 * (door ? -1 : 1), INKED, 0, 1, 0.9, 0.5, 0.95);
      } else {
        const r = Math.max(p.w, p.h) * 0.5 + 0.25;
        for (const i of [0, 1, 2]) { const t = (time * 0.45 + i / 3) % 1; ring(x, y, r * (0.35 + 0.75 * t), 0.14, c, (1 - t) * 0.95, { fill: 0.12 }); }
        add(circle(Math.floor(time * 7) % 12), x, y, r, r * 0.6, GLOW, 0, ...c, 0.75);
        add(NONE, x, y - 1.35, r * 0.8, 1.45, BEAM, x, ...c, 0.4 + 0.15 * beat);
      }
      pool(x, y, 2.6, c, 0.45);
      if (near < (door || inside ? 3.2 : 9)) labels.push([label(MAPS[p.to.map]?.name ?? '', 'place', '#fff2b8'), x, y - (door ? 2.6 : inside ? -0.1 : 1.9), 1]);
    }
  }

  let labels = [], gloom = 0.1;   // gloom: how much an effect lights the ground, more in the dark
  const tap = { x: 0, y: 0, t: 9, key: '' };
  function mark(x, y) { Object.assign(tap, { x, y, t: 0 }); }

  function drawAim(aim, hover) {
    const p = views.get(S.player.id), at = hover ?? pointer;
    if (!aim || !p) return;
    if (aim.skill) {
      const k = SKILLS[aim.skill], range = typeof k.range === 'number' && k.range > 0 ? k.range : 0, c = rgb(k.look.colour);
      if (range) ring(p.x, p.y, range, 0.02, rgb('#ffffff'), 0.55, { dashes: 40, fill: 0.07, glow: 0, flat: 1 });
      if (at) { const far = range && Math.hypot(at.x - p.x, at.y - p.y) > range + 0.6, r = Math.max(0.6, (k.area || 0) + 0.5); ring(at.x, at.y, r, 0.12 / r, far ? rgb('#ff6a5a') : c, 0.95, { fill: 0.4, flat: 1 }); add(circle(Math.floor(time * 9) % 12), at.x, at.y, r * 0.96, r * 0.96, GLOW, 0, ...c, 0.5); }
    } else if (aim.furniture && at) {
      const it = ITEMS[aim.furniture], o = { type: it.object, x: Math.floor(at.x), y: Math.floor(at.y), w: it.w ?? 1, h: it.h ?? 1, dir: aim.dir ?? 0, seed: 1 }, s = standObject(o);
      box(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, rgb(noRoom(S, aim.furniture, o.x, o.y) ? '#ff6a5a' : '#8fe07a'), 0.35);
      labels.push([rectOf(s), s.cx, s.cy, 0.72, s.hw, s.hh]);
    }
  }

  /** The whole picture. It reads S and plays S.fx, and changes neither. */
  function draw(state, dt, { hover = null, aim = null } = {}) {
    const from = performance.now(), real = Math.min(0.1, (from - last) / 1000);
    last = from;
    if (!map || !ready()) return;
    S = state;
    frame++;
    spent = painted = 0;
    const step = Math.min(dt, 0.1), air = dt > 0 ? Math.min(dt, 0.1) : real;
    time += air;
    resize();
    if (map.id === 'home' && JSON.stringify(S.home.furniture) !== furnitureMark) furnish(S);
    count = lampCount = 0;
    labels = [];

    // Who is where
    const here = actorsHere(S);
    for (const a of here) glide(a, viewOf(a), step);
    for (const [id, v] of views) if (v.seen !== frame && v.seen < frame - 40) views.delete(id);
    const hero = views.get(S.player.id);
    follow(hero, camX < -500 ? 1 : 1 - Math.exp(-9 * real));
    shake = Math.max(0, shake - air * 0.5);
    if (shake) { camX += any(-1, 1) * shake * 0.5; camY += any(-1, 1) * shake * 0.5; }

    for (const e of S.fx) play(e);
    for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= time) later.splice(i, 1)[0].go();

    // Light: the hour outside, the room's own light inside
    const sky = skyAt(hour(S)), night = sky[4], base = map.light ?? 1;
    const ambient = theme.deep ? [base * 0.95 + 0.06, base * 0.9 + 0.08, base * 1.02 + 0.16] : theme.inside ? [1.06, 1, 0.9].map((v, i) => v * base * lerp(1, [0.66, 0.62, 0.8][i], night)) : [sky[1], sky[2], sky[3]].map(v => v * lerp(0.75, 1, base));
    if (theme.deep) for (const a of here) { if (inParty(S, a)) { const v = views.get(a.id); pool(v.x, v.y - 0.4, a === S.player ? 9.5 : 5, rgb('#ffe2b4'), a === S.player ? 0.95 : 0.4); } } else if (night > 0) pool(hero.x, hero.y - 0.4, 4.5, rgb('#ffd9a0'), 0.34 * night);
    gloom = 0.08 + 0.26 * (theme.deep ? 1 : night);
    weather(air, theme.deep || theme.inside ? 0 : night);

    // On the ground
    for (const s of flats) if (inView(s.x + s.wideAs / 2, s.y, s.wideAs + 3)) drawStill(s, night, air, null);
    const standing = [];
    drawPortals(night);
    for (const z of S.zones) if (z.map === map.id) drawZone(z, air, standing);
    sweep(under, air);
    const target = S.player.target, path = S.player.path, end = path?.length ? path.at(-1) : null, key = end ? `${end[0] ?? end.x}|${end[1] ?? end.y}` : '';
    if (key && key !== tap.key && !target) mark(end[0] ?? end.x, end[1] ?? end.y);
    tap.key = key;
    tap.t += air;
    if (tap.t < 0.7) { const t = tap.t / 0.7; ring(tap.x, tap.y, 0.5 - 0.26 * t, 0.24, rgb('#b8ff8a'), 1 - t * t, { fill: 0.3 }); add(bit('point'), tap.x, tap.y - 0.55 + 0.25 * t, 0.16, 0.16, INKED, 0, 0.75, 1, 0.55, 1 - t * t); }

    // First every shadow, so that none falls on somebody's feet
    let low = 0, up = solid.length;
    const top = camY - halfH - 0.4, bottom = camY + halfH + 9;
    while (low < up) { const mid = (low + up) >> 1; if (solid[mid].y < top) low = mid + 1; else up = mid; }
    let stop = low;
    for (; stop < solid.length && solid[stop].y < bottom; stop++) {
      const s = solid[stop];
      if (s.y > camY + halfH + 1 || Math.abs(s.cx - camX) > halfW + s.hw + 1) continue;
      if (s.base) shadow(s.x + 0.08, s.y - 0.05, s.base * (s.size ?? 1), s.base * 0.42, 0.42);
      else if (s.object && s.object.type !== 'crop') { if (s.wideAs > 1.5) shadow(s.x + s.wideAs / 2 + 0.08, s.y - 0.14, s.wideAs / 2 + 0.14, 0.32, 0.36, 1); else shadow(s.x + s.wideAs / 2 + 0.06, s.y - 0.14, s.wideAs * 0.5, 0.2, 0.42); }
    }
    const shown = [];
    for (const a of here) {
      const v = views.get(a.id);
      if (!inView(v.x, v.y, 2 + scaleOf(a) * 1.5)) continue;
      const p = pose(a, v), hidden = has(a, 'hide') || has(a, 'cloak') || has(a, 'conceal');
      if (hidden && !inParty(S, a)) continue;
      shown.push({ y: p.foot, a, v, p, alpha: hidden ? 0.45 : 1 });
      if (!p.on) shadow(p.x, p.y - 0.03, 0.42 * scaleOf(a), 0.17 * scaleOf(a), 0.4 * (hidden ? 0.4 : 1));
      if (a.id === target) ring(v.x, v.y, 0.62 * Math.max(1, scaleOf(a)), 0.2, rgb('#ff5a4a'), 0.95, { dashes: 4, glow: 0 });
      else if (hover?.id === a.id) ring(v.x, v.y, 0.58 * Math.max(1, scaleOf(a)), 0.12, rgb(a.kind === 'mob' ? '#ffe08a' : '#ffffff'), 0.9, { fill: 0.2 });
      if (a.cast) {
        const el = SKILLS[a.cast.skill]?.element, c = rgb(el ? ELEMENTS[el][1] : SKILLS[a.cast.skill]?.look?.colour ?? '#8fdcff');
        add(circle(Math.floor(time * 12) % 12), v.x, v.y, 1.25, 0.74, GLOW, 0, ...c, 1);
        add(NONE, v.x, v.y - 0.8, 0.95, 0.95, BEAM, 0.3, ...c, 0.32);
        pool(v.x, v.y, 2.6, c, 0.5);
        if (Math.random() < air * 16) part('spark', v.x + any(-0.8, 0.8), v.y + any(-0.3, 0.3), 0, { vz: any(0.8, 1.8), life: 0.7, from: 0.13, colour: c });
        const goal = a.cast.target ? where(a.cast.target) : a.cast.x !== undefined ? a.cast : null, wideAs = SKILLS[a.cast.skill]?.area ?? 0;
        if (goal && goal.v !== v) ring(goal.x, goal.y, Math.max(0.7, wideAs + 0.5), 0.1, c, 0.8, { dashes: 10, fill: 0.15, flat: wideAs ? 1 : 0.6 });
      }
    }
    for (const d of S.drops) {
      if (!inView(d.x, d.y, 1)) continue;
      const v = viewOf(d);
      v.seen = frame; v.beat = v.born === undefined ? 0 : v.beat + air; v.born = 1; v.drop = true;
      const t = v.beat, hop = t < 0.8 ? Math.abs(Math.sin(t / 0.8 * Math.PI * 2)) * 0.75 * (1 - t) : 0.04 + 0.04 * Math.sin(time * 2.4 + d.x), spin = t < 0.5 ? t * 12 : 0;
      shadow(d.x, d.y, 0.22, 0.09, 0.4);
      shown.push({ y: d.y, go() { const it = ITEMS[d.item]; add(iconBit(it?.look ?? { shape: 'coin', colour: '#ffd75a' }), d.x, d.y - 0.24 - hop, 0.27, 0.27, INKED, 0, 1, 1, 1, 1, Math.cos(spin), Math.sin(spin)); if (time * 0.7 % 1 < 0.35) add(bit('spark'), d.x + 0.14, d.y - 0.42 - hop, 0.12, 0.12, GLOW, 0, 1, 1, 0.8, 1); if (hover?.id === d.id && it) labels.push([label(d.n > 1 ? `${it.name} ×${d.n}` : it.name, 'name', '#ffe9a8'), d.x, d.y - 0.85, 1]); } });
    }
    for (let i = ghosts.length - 1; i >= 0; i--) {
      const g = ghosts[i];
      g.t += air;
      if (g.t > 1.5) { ghosts.splice(i, 1); continue; }
      shown.push({ y: g.v.y, go() { drawBody(g.a, g.v, { pose: 'dead', frame: 0, dir: g.v.side, x: g.v.x, y: g.v.y, lift: 0 }, Math.min(1, (1.5 - g.t) * 1.4)); } });
    }
    shown.push(...standing);
    shown.sort((a, b) => a.y - b.y);

    // Back to front: what stands still and what moves, in the order of their feet
    let next = 0;
    const person = s => (s.go ? s.go() : drawBody(s.a, s.v, s.p, s.alpha));
    for (let i = low; i < stop; i++) {
      while (next < shown.length && shown[next].y <= solid[i].y) person(shown[next++]);
      drawStill(solid[i], night, air, hero);
    }
    while (next < shown.length) person(shown[next++]);
    sweep(parts, air);

    // Above everybody's heads
    const px = 1 / zoom, signs = [];
    for (const { a, v, p } of shown) {
      if (!a) continue;
      const mob = a.kind === 'mob', kind = mob ? MONSTERS[a.type] : null, head = p.y - (p.pose === 'dead' || p.pose === 'sleep' ? 0.7 : p.pose === 'rest' ? 1.45 : tallOf(a)), max = maxHp(a), ally = inParty(S, a), hovered = hover?.id === a.id, on = hovered || a.id === target || a.talking;
      let y = head - 9 * px;
      if (a.hp > 0 && (mob ? a.hp < max || on || kind.boss : ally && (a.hp < max || S.mobs.some(m => m.target)))) { drawBar(p.x, y, (mob && kind.boss ? 44 : 24) * px, a.hp / max, mob ? rgb(a.hp / max < 0.3 ? '#ff8a3a' : '#f0504a') : rgb(a.hp / max < 0.3 ? '#ff6a4a' : '#6ade5a')); y -= 9 * px; }
      if (a.cast && a.cast.end > a.cast.start) { drawBar(p.x, y, 27 * px, (S.clock - a.cast.start) / (a.cast.end - a.cast.start), rgb('#ffd24a')); y -= 9 * px; }
      const close = !mob && a !== S.player && Math.hypot(v.x - hero.x, v.y - hero.y) < 4.5;
      const wild = kind?.mood === 'feral' && a.hp > 0 && Math.hypot(v.x - hero.x, v.y - hero.y) < 8;
      if (on || ally && a !== S.player || close || wild || kind?.boss) {
        const r = label(mob ? `${a.name ?? kind.name}  Lv ${a.lv}` : a.name, 'name', mob ? (kind.boss ? '#ffb03a' : kind.mood === 'feral' ? '#ff9a8a' : '#fff0b0') : ally ? '#a8f0a0' : '#ffffff');
        y -= r.high / dense / 2 * px;
        labels.push([r, p.x, y, 1]);
        y -= (r.high / dense / 2 + 3) * px;
      }
      if (a.id === target) { add(bit('point'), p.x, y - 8 * px - Math.abs(Math.sin(time * 4)) * 7 * px, 9 * px, 9 * px, INKED, 0, 1, 0.42, 0.34, 1); y -= 22 * px; }
      const ill = a.effects?.filter(e => SIGN_NAMES.includes(e.id)) ?? [], n = Math.min(4, ill.length);
      for (let i = 0; i < n; i++) signs.push([ill[i].id, p.x + (i - (n - 1) / 2) * 21 * px, y - 10 * px + Math.sin(time * 3 + i) * 1.5 * px, 10 * px]);
      if (n) y -= 22 * px;
      if ((p.pose === 'bed' || p.pose === 'sleep') && !n) signs.push(['sleep', p.x + 14 * px, y - 8 * px + Math.sin(time * 2) * 3 * px, 11 * px]);
      const said = shouts.get(a.id), felt = shouts.get(a.id + ':e');
      if (said) {
        said.t += air;
        if (said.t > said.life) shouts.delete(a.id);
        else { const r = label(said.say, said.kind, said.kind === 'shout' ? '#fff3c0' : '#ffffff'), k = Math.min(1, 0.6 + said.t * 5); labels.push([r, p.x, y - (r.high / dense / 2 + 2) * px, Math.min(1, (said.life - said.t) * 4), k]); y -= (r.high / dense + 4) * px; }
      }
      if (felt) {
        felt.t += air;
        if (felt.t > felt.life) shouts.delete(a.id + ':e');
        else { const t = felt.t, k = t < 0.18 ? 0.3 + t / 0.18 : 1.3 - Math.min(0.3, (t - 0.18) * 2); signs.push([felt.emote, p.x + 0.3, y - 15 * px, 15 * px * k, Math.min(1, (felt.life - t) * 4)]); }
      }
    }
    for (const [r, x, y, a, k = 1, hh] of labels) if (hh) add(r, x, y, k, hh, INKED, 0, 1, 1, 1, a); else flat(r, x, y, a, k);
    for (const [name, x, y, half, a = 1] of signs) add(sign(name), x, y, half, half, INKED, 0, 1, 1, 1, a);
    drawNumbers(air);
    const marks = labels.length;
    drawAim(aim, hover);
    for (const [r, x, y, a, k, hh] of labels.slice(marks)) add(r, x, y, k, hh, INKED, 0, 1, 1, 1, a);

    if (freely || spent < 1) paintAhead();
    send(ambient);
    freely = false;
    const ms = performance.now() - from;
    times.frame = times.frame ? lerp(times.frame, ms, 0.08) : ms;
    times.last = ms;
  }

  /** One painting of something that is about to come into view. */
  function paintAhead() {
    let best = null, near = 1e9;
    for (let i = frame % 4; i < solid.length; i += 4) {
      const s = solid[i];
      if (s.rect?.age === still.age || still.kept.has(s.key)) continue;
      const d = Math.abs(s.cx - camX) + Math.abs(s.cy - camY);
      if (d < near) { near = d; best = s; }
    }
    if (best) rectOf(best);
  }

  function send(ambient) {
    const seen = drawGround(), view = p => gl.uniform4f(p.uView, camX, camY, halfW, halfH);
    const use = p => { gl.useProgram(p.program); view(p); if (p.uTime) gl.uniform1f(p.uTime, time); };
    const instances = (buffer, data, n) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FIELDS);
      for (let i = 1; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FIELDS * 4, (i - 1) * 16); }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      for (let i = 1; i < 5; i++) gl.disableVertexAttribArray(i);
    };
    bind(0, gl.TEXTURE_2D_ARRAY, artTexture);
    bind(1, gl.TEXTURE_2D, dummy);
    gl.bindFramebuffer(gl.FRAMEBUFFER, light.frame);
    gl.viewport(0, 0, light.w, light.h);
    gl.disable(gl.BLEND);
    use(programs.light);
    gl.uniform4f(programs.light.uPlace, camX - halfW, camY - halfH, halfW * 2, halfH * 2);
    gl.uniform3f(programs.light.uAmbient, ...ambient);
    gl.uniform1f(programs.light.uClouds, theme.deep || theme.inside ? 0 : 0.15);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    const p = programs.sprite;
    use(p);
    gl.uniform1i(p.uArt, 0);
    gl.uniform1i(p.uLight, 1);
    gl.uniform1f(p.uScale, 0.5);
    if (lampCount) instances(pools, lamps, lampCount);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.1, 0.07, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    const f = programs.floor;
    use(f);
    bind(0, gl.TEXTURE_2D_ARRAY, groundTexture);
    bind(1, gl.TEXTURE_2D, light.texture);
    gl.uniform1i(f.uGround, 0);
    gl.uniform1i(f.uLight, 1);
    gl.uniform1f(f.uEdge, 2 / (1024 * K));
    gl.uniform3f(f.uFoam, ...(theme === THEMES.keep ? [1, 0.55, 0.5] : theme === THEMES.crypt ? [0.7, 0.62, 1] : [0.94, 1, 1]));
    for (const c of seen) {
      gl.uniform4f(f.uPlace, c.x * CHUNK, c.y * CHUNK, CHUNK, CHUNK);
      gl.uniform1f(f.uLayer, c.layer);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.enable(gl.BLEND);
    use(p);
    bind(0, gl.TEXTURE_2D_ARRAY, artTexture);
    gl.uniform1f(p.uScale, 1);
    if (count) instances(sprites, list, count);
  }

  /* ---- Pointing ---- */

  let pointer = null;
  /** What is under a point of the canvas, given in page pixels. */
  function at(px, py) {
    const x = px / zoom + camX - halfW, y = py / zoom + camY - halfH, found = { x, y, id: null, object: null, portal: null };
    pointer = found;
    if (!map) return found;
    const slack = 7 / zoom;
    let best = -1;
    for (const [id, v] of views) {
      if (v.seen < frame - 1) continue;
      const a = v.actor;
      if (v.drop) { if (best < 0 && Math.hypot(v.x - x, v.y - 0.24 - y) < 0.36 + slack) { found.id = id; best = 0; } continue; }
      if (!a || !alive(a) && a.kind === 'mob') continue;
      const s = scaleOf(a), half = (a.kind === 'mob' ? 0.5 : 0.4) * s + slack, seatY = a.act === 'sleep' ? 0.4 : 0;
      if (Math.abs(v.x - x) < half && y < v.y + 0.18 + slack + seatY && y > v.y - tallOf(a) - slack && v.y > best && (a.kind !== 'player' || best < 0)) { best = v.y; found.id = id; }
    }
    found.portal = map.portals.find(p => x >= p.x - 0.1 && x < p.x + p.w + 0.1 && y >= p.y - 0.1 && y < p.y + p.h + 0.1) ?? null;
    let front = -1;
    for (const o of objects) {
      const w = o.w ?? 1, h = o.h ?? 1, foot = o.y + h, inside = x >= o.x && x < o.x + w && y >= o.y && y < foot;
      const above = Math.min(1.5, objectReach({ ...o, w, h })[1] / UNIT * 0.7);
      if (o.type !== 'rug' && x >= o.x && x < o.x + w && y >= o.y - (o.type === 'house' ? 0 : above) && y < foot && foot + (inside ? 50 : 0) > front) { front = foot + (inside ? 50 : 0); found.object = o; }
    }
    return found;
  }

  /* ---- Pictures for the screens ---- */

  /** A bust for the talk screen. Mood: neutral happy love sad angry shy. The look alone does not say who is a woman, so `female` may be given. */
  function portrait(target, look, mood = 'neutral', female) {
    const person = S && Object.values(S.people).find(p => p.look === look);
    paintPortrait(target, look === S?.player.look ? lookOf(S.player) : look, mood, female ?? look.female ?? person?.female ?? sexes.get(look) ?? false);
  }
  function icon(target, look) {
    const c = target.getContext('2d'), size = Math.min(target.width, target.height);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, target.width, target.height);
    c.translate(target.width / 2, target.height / 2);
    c.scale(size / 35, size / 35);
    paintIcon(c, look ?? {});
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; setUp(); freely = true; });
  setTimeout(setUp, 60);   // after the title, which would otherwise wait for the programs

  return {
    setMap, draw, ready, at, screen: screen_, zoomBy, resize, portrait, icon, mark,
    stats: () => ({ ms: times.frame, last: times.last, map: times.map, sprites: count, lights: lampCount, painted, frames: frames.size, chunks: chunks.size, zoom }),
  };
}
