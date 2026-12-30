/**
 * Every painting in Runehearth, made with canvas paths. render.js puts them on screen; nothing here knows about the game.
 *
 *   1. Brushes    colours, smooth curves, cel shading
 *   2. People     a small rig (hands and feet are placed, elbows and knees follow), dressed from OUTFITS, HAIR and extras
 *   3. Portraits  the same looks as a detailed bust with an expression
 *   4. Monsters   one painter per body, any two colours
 *   5. Places     trees, rocks, plants, furniture, houses
 *   6. Icons      items and skills
 *
 * One cell of the map is 64 units. A figure stands on (0, 0) and y grows downwards.
 */

/* ---------------------------------------------------------------- 1. Brushes */

const parsed = new Map();
function rgb(hex) {
  let v = parsed.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1, 7), 16) || 0;
    parsed.set(hex, v = [n >> 16, (n >> 8) & 255, n & 255]);
  }
  return v;
}
export function mix(a, b, t) {
  const p = rgb(a), q = rgb(b);
  const at = i => Math.round(p[i] + (q[i] - p[i]) * t);
  return '#' + ((1 << 24) | (at(0) << 16) | (at(1) << 8) | at(2)).toString(16).slice(1);
}
// Shadows lean to violet and light to cream, which keeps the colours warm.
const dark = (c, t = 0.3) => mix(c, '#2a1548', t);
const light = (c, t = 0.35) => mix(c, '#fff6d8', t);
const ink = c => mix(c, '#22101e', 0.74);
const SKIN_SHADE = '#a8404a';

const LEATHER = '#8d5c37', DARKLEATHER = '#5b3d30', STEEL = '#c3cedd', GOLD = '#ecc04e', LINEN = '#f6efe0', COAL = '#443c50', WOOD = '#a9713f', FUR = '#efe3cd';

/** The same numbers for the same seed, so a painting never changes between visits. */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth line through points. A point written [x, y, 1] is a sharp corner. */
function curve(points, open = false) {
  const p = new Path2D(), n = points.length, at = i => points[open ? Math.max(0, Math.min(n - 1, i)) : (i + n) % n];
  p.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k = b[2] ? 0 : 1 / 6, m = d[2] ? 0 : 1 / 6;
    p.bezierCurveTo(b[0] + (d[0] - a[0]) * k, b[1] + (d[1] - a[1]) * k, d[0] - (e[0] - b[0]) * m, d[1] - (e[1] - b[1]) * m, d[0], d[1]);
  }
  if (!open) p.closePath();
  return p;
}
const poly = points => {
  const p = new Path2D();
  points.forEach(([x, y]) => p.lineTo(x, y));
  p.closePath();
  return p;
};
const oval = (x, y, rx, ry = rx, turn = 0) => {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, turn, 0, 7);
  return p;
};
const box = (x, y, w, h, r = 0) => {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
};
/** The left half of a shape, given from top to bottom, and its mirror image. */
const both = half => [...half, ...half.filter(([x]) => x).map(([x, y, k]) => [-x, y, k]).reverse()];

/** Brushes bound to one canvas. `cel` is the look of the whole game: flat colour, one shadow, one light, a tinted outline. */
function pen(c, thin = 1) {
  c.lineCap = c.lineJoin = 'round';
  const brush = { thin };   // portraits have finer lines than sprites
  const fill = (shape, colour, alpha = 1) => {
    c.globalAlpha = alpha;
    c.fillStyle = colour;
    c.fill(shape instanceof Path2D ? shape : curve(shape));
    c.globalAlpha = 1;
  };
  const line = (shape, colour, wide = 1.2, alpha = 1) => {
    c.globalAlpha = alpha;
    c.strokeStyle = colour;
    c.lineWidth = wide * brush.thin;
    c.stroke(shape instanceof Path2D ? shape : curve(shape, true));
    c.globalAlpha = 1;
  };
  const inside = (shape, paint) => {
    c.save();
    c.clip(shape);
    paint();
    c.restore();
  };
  function cel(shape, colour, { dx = -2.2, dy = -1.8, deep = 0.3, line: wide = 1.3, shade, hi = 0, paint } = {}) {
    const s = shape instanceof Path2D ? shape : curve(shape);
    fill(s, shade ?? dark(colour, deep));
    c.save();
    c.clip(s);
    c.translate(dx, dy);
    fill(s, colour);
    if (hi) {
      c.translate(dx * 2.2, dy * 2.2);
      fill(s, light(colour, hi));
    }
    c.restore();
    if (paint) inside(s, paint);
    if (wide) line(s, ink(colour), wide);
    return s;
  }
  /** An arm or a leg: a thick line through joints, `wide` for each part of it. */
  function limb(points, wide, colour, shade) {
    const widths = Array.isArray(wide) ? wide : [wide];
    const run = (style, grow, k, ox) => {
      c.strokeStyle = style;
      for (let i = 0; i + 1 < points.length; i++) {
        c.lineWidth = (widths[i] ?? widths.at(-1)) * k + grow * brush.thin;
        c.beginPath();
        c.moveTo(points[i][0] + ox, points[i][1]);
        c.lineTo(points[i + 1][0] + ox, points[i + 1][1]);
        c.stroke();
      }
    };
    run(ink(colour), 2.4, 1, 0);
    run(shade ?? dark(colour), 0, 1, 0);
    run(colour, 0, 0.66, -widths[0] * 0.14);
  }
  return Object.assign(brush, { c, fill, line, inside, cel, limb });
}

/* ---------------------------------------------------------------- 2. People */

const [FRONT, SIDE, BACK] = [0, 1, 2];

/** What each outfit is made of. `a` and `b` are the look's two colours, `f` is true for a woman. Heights are in units above the feet. */
const OUTFITS = {
  novice: (a, b, f) => ({ legs: '#a58a68', boots: [13, LEATHER], top: a, sleeve: ['short', a], skirt: f ? [25, 3, a, { trim: b }] : [33, 1, a, { trim: b }], belt: LEATHER, vest: b, strap: LEATHER }),
  sword: (a, b, f) => ({ legs: COAL, boots: [19, STEEL], top: a, sleeve: ['long', a], glove: STEEL, skirt: f ? [25, 4, a, { trim: b, split: 1 }] : [29, 2, a, { trim: b, split: 1 }], plate: STEEL, belt: LEATHER, pauldron: [STEEL, 1], neck: b }),
  mage: (a, b, f) => ({ legs: f ? COAL : DARKLEATHER, boots: [15, DARKLEATHER], top: a, sleeve: ['wide', a, b], skirt: [f ? 23 : 17, 6, a, { trim: b, panel: b }], belt: GOLD, mantle: [b, 1], gem: '#6fd3ff' }),
  archer: (a, b, f) => ({ legs: f ? '#c9b48c' : '#8f7a5a', boots: [21, LEATHER], top: a, sleeve: ['short', a], glove: LEATHER, skirt: [28, 4, a, { trim: b, jag: 1 }], belt: LEATHER, vest: LEATHER, strap: DARKLEATHER, quiver: 1, scarf: [b, 0] }),
  acolyte: (a, b) => ({ boots: [8, LEATHER], top: a, sleeve: ['wide', a, b], skirt: [6, 6, a, { trim: b, panel: LINEN }], belt: b, mantle: [LINEN, 1], cross: b }),
  thief: (a, b, f) => ({ legs: f ? dark(a, 0.5) : COAL, boots: [16, DARKLEATHER], top: a, sleeve: ['none'], glove: LINEN, wraps: 1, skirt: [32, 2, a, { jag: 1 }], belt: LEATHER, pouches: 1, scarf: [b, 1], strap: DARKLEATHER }),
  merchant: (a, b, f) => ({ legs: '#b79768', boots: [14, LEATHER], top: LINEN, sleeve: ['rolled', LINEN], skirt: f ? [18, 7, a, { trim: b }] : [30, 2, a], vest: a, belt: DARKLEATHER, pouches: 1, scarf: [b, 0], hat: 'cap' }),
  knight: (a, b) => ({ legs: STEEL, boots: [20, STEEL], top: STEEL, sleeve: ['long', STEEL], glove: STEEL, plate: STEEL, tabard: a, skirt: [24, 4, a, { trim: GOLD, split: 1 }], belt: GOLD, pauldron: [STEEL, 2], cape: [7, b] }),
  crusader: (a, b) => ({ legs: STEEL, boots: [18, STEEL], top: LINEN, sleeve: ['long', STEEL], glove: STEEL, skirt: [12, 5, LINEN, { trim: a, split: 1 }], cross: a, bigCross: 1, belt: GOLD, pauldron: [b, 2], cape: [9, a], neck: STEEL }),
  wizard: (a, b) => ({ boots: [8, DARKLEATHER], top: a, sleeve: ['wide', a, b], skirt: [5, 8, a, { trim: b, panel: dark(a, 0.45), stars: b }], belt: b, high: b, cape: [6, dark(a, 0.35)], gem: '#ff8fb4', mantle: [dark(a, 0.25), 1, b] }),
  sage: (a, b) => ({ legs: LINEN, boots: [15, DARKLEATHER], top: b, sleeve: ['long', a], skirt: [16, 4, b, { trim: GOLD }], coat: [8, a, GOLD], belt: LEATHER, pouches: 1, stole: LINEN }),
  hunter: (a, b) => ({ legs: '#9c8259', boots: [23, LEATHER], top: a, sleeve: ['short', a], glove: DARKLEATHER, skirt: [29, 4, a, { trim: b, jag: 1 }], belt: DARKLEATHER, fur: FUR, cape: [26, b], strap: LEATHER, quiver: 1, pouches: 1 }),
  bard: (a, b, f) => ({ legs: f ? LINEN : b, boots: [17, LEATHER], top: a, sleeve: ['puff', b, a], skirt: [f ? 23 : 31, 5, a, { trim: GOLD }], belt: GOLD, buttons: GOLD, cape: [22, b], neck: LINEN, hat: 'plume' }),
  priest: (a, b) => ({ boots: [7, DARKLEATHER], top: a, sleeve: ['wide', a, GOLD], skirt: [4, 6, a, { trim: GOLD, panel: b }], belt: GOLD, stole: b, high: LINEN, cross: GOLD }),
  monk: (a, b) => ({ legs: LINEN, baggy: 1, boots: [9, DARKLEATHER], top: a, sleeve: ['none'], glove: LINEN, wraps: 1, skirt: [24, 3, a, { trim: b, split: 1 }], sash: b, wrap: b, beads: 1 }),
  assassin: (a, b) => ({ legs: dark(a, 0.55), boots: [22, COAL], top: a, sleeve: ['long', dark(a, 0.45)], glove: COAL, skirt: [20, 2, a, { trim: b, split: 1, jag: 1 }], belt: COAL, strap: COAL, scarf: [b, 2], pouches: 1, high: dark(a, 0.45) }),
  rogue: (a, b) => ({ legs: COAL, boots: [20, LEATHER], top: LINEN, sleeve: ['long', a], glove: DARKLEATHER, coat: [23, a, b], belt: LEATHER, sash: b, pouches: 1, fur: b }),
  blacksmith: (a, b, f) => ({ legs: '#6e6272', boots: [16, DARKLEATHER], top: b, sleeve: ['rolled', b], glove: DARKLEATHER, skirt: f ? [22, 5, a] : [33, 1, a], apron: LEATHER, belt: DARKLEATHER, vest: a, hat: 'goggles' }),
  alchemist: (a, b) => ({ legs: '#d9cdb8', boots: [18, LEATHER], top: b, sleeve: ['long', a], glove: LEATHER, skirt: [25, 3, b], coat: [10, a, GOLD], belt: LEATHER, vials: 1, cape: [30, a] }),
  apron: (a, b) => ({ boots: [8, LEATHER], top: a, sleeve: ['puff', a, LINEN], skirt: [8, 7, a, { trim: b }], apron: LINEN, belt: LINEN, neck: LINEN, ribbon: b }),
  dress: (a, b, f) => f ? { boots: [10, LEATHER], top: a, sleeve: ['puff', a, b], skirt: [16, 8, a, { trim: b }], sash: b, neck: LINEN, ribbon: b } : OUTFITS.tunic(a, b),
  gown: (a, b, f) => f ? { boots: [4, b], top: a, sleeve: ['long', a], skirt: [1, 10, a, { trim: b, panel: light(a, 0.4) }], sash: b, gem: b, neck: light(a, 0.5), lace: b } : OUTFITS.bard(a, b),
  robe: (a, b) => ({ boots: [6, LEATHER], top: a, sleeve: ['wide', a, b], skirt: [5, 5, a, { trim: b }], sash: b, wrap: b }),
  tunic: (a, b, f) => ({ legs: b, boots: [14, LEATHER], top: a, sleeve: ['long', a], skirt: [f ? 20 : 28, 3, a, { trim: light(a, 0.5) }], belt: LEATHER, neck: LINEN, lace: LINEN }),
  furs: (a, b) => ({ legs: LEATHER, boots: [18, LEATHER], bootFur: FUR, top: a, sleeve: ['long', a, FUR], glove: LEATHER, skirt: [15, 5, a, { trim: FUR, wideTrim: 1 }], belt: b, fur: FUR, buttons: b }),
  'swim-wrap': (a, b, f) => ({ legs: 'skin', boots: [3, WOOD], top: f ? a : LINEN, sleeve: ['none'], skirt: [12, 4, b, { trim: a, split: 1, blooms: light(b, 0.6) }], sash: a, neck: light(a, 0.5) }),
  sailor: (a, b) => ({ legs: LINEN, boots: [18, DARKLEATHER], top: LINEN, stripes: a, sleeve: ['long', a, GOLD], coat: [25, a, GOLD], belt: LEATHER, scarf: [b, 0], hat: 'captain', buttons: GOLD }),
  nun: (a, b) => ({ boots: [5, DARKLEATHER], top: a, sleeve: ['wide', a, LINEN], skirt: [4, 5, a, { trim: b }], belt: LEATHER, mantle: [LINEN, 0], cross: b, hat: 'veil' }),
  scholar: (a, b, f) => ({ legs: COAL, boots: [13, DARKLEATHER], top: LINEN, sleeve: ['long', LINEN], skirt: f ? [8, 5, b] : [34, 1, b], vest: a, belt: LEATHER, mantle: [a, 1, GOLD], buttons: GOLD, ribbon: b }),
  innkeeper: (a, b, f) => ({ legs: '#8a7358', boots: [12, LEATHER], top: LINEN, sleeve: ['puff', LINEN, LINEN], skirt: f ? [10, 8, b, { trim: a }] : [33, 1, b], vest: a, lace: LINEN, apron: LINEN, belt: a }),
  smith: (a, b, f) => ({ legs: '#6c5a50', boots: [16, DARKLEATHER], top: a, sleeve: ['rolled', a], glove: DARKLEATHER, skirt: f ? [20, 4, b] : [33, 1, a], apron: DARKLEATHER, belt: LEATHER }),
  farmer: (a, b, f) => ({ legs: a, boots: [15, DARKLEATHER], top: b, check: 1, sleeve: ['rolled', b], bib: a, skirt: f ? [18, 6, a] : null, hat: 'straw', scarf: ['#d8574a', 0] }),
  guard: (a, b) => ({ legs: COAL, boots: [18, STEEL], top: '#9aa6b8', mail: 1, sleeve: ['long', '#9aa6b8'], glove: STEEL, tabard: a, skirt: [22, 3, a, { trim: b, split: 1 }], belt: LEATHER, pauldron: [STEEL, 2], hat: 'helm', helm: b }),
  dancer: (a, b) => ({ boots: [3, GOLD], legs: LINEN, baggy: 1, top: a, sleeve: ['sheer', b, GOLD], skirt: [9, 9, a, { trim: GOLD, panel: b, split: 1 }], coins: GOLD, neck: light(a, 0.5), gem: '#ffd76a', lace: GOLD }),
};
/** An outfit as this person wears it. Men get broad straight cuts: long robes hang open over a tunic, trousers and boots. */
function dressed(look, a, b, f) {
  const wear = (OUTFITS[look.outfit] ?? OUTFITS.tunic)(a, b, f);
  if (f) return wear;
  if (!wear.legs) Object.assign(wear, { legs: COAL, boots: [16, wear.boots[1]] });
  if (wear.hat === 'veil') delete wear.hat;
  if (!wear.skirt) return wear;
  const [high, , colour, o = {}] = wear.skirt;
  if (high < 20 && !wear.coat && !wear.apron && !wear.bigCross && wear.legs !== 'skin') { wear.robe = [Math.max(high, 13), 1.5, colour, { ...o, split: 1 }]; wear.skirt = null; }
  else wear.skirt = [Math.max(high, wear.tabard || wear.plate ? 26 : 31), 1, colour, { ...o, panel: undefined }];
  return wear;
}
export const OUTFIT_NAMES = Object.keys(OUTFITS);
export const HAIR_NAMES = ['short', 'long', 'ponytail', 'bun', 'braid', 'twin-tails', 'bob', 'curly', 'shaved', 'wavy', 'hime', 'messy', 'beard'];
export const EXTRA_NAMES = ['cat-ears', 'fox-ears', 'wolf-ears', 'rabbit-ears', 'elf-ears', 'horns', 'antlers', 'halo', 'feather-wings', 'bat-wings', 'dragon-wings', 'fox-tail',
  'cat-tail', 'wolf-tail', 'fish-tail', 'snake-tail', 'dragon-tail', 'leaves', 'flower', 'crown', 'witch-hat', 'glasses', 'scarf', 'hood', 'circlet', 'scales', 'glow'];

/** The middle joint of an arm or leg, so that both bones keep their length. `bend` says to which side it folds. */
function joint([x, y], [tx, ty], bone, bend) {
  const dx = tx - x, dy = ty - y, d = Math.min(Math.hypot(dx, dy) || 0.01, bone * 2 - 0.01);
  const out = Math.sqrt(bone * bone - d * d / 4) * bend, l = Math.hypot(dx, dy) || 1;
  return [x + dx / 2 - dy / l * out, y + dy / 2 + dx / l * out];
}

const SWINGS = new Set(['sword', 'dagger', 'greatsword', 'axe', 'mace', 'book', 'instrument', 'staff', 'hoe']);

const DAILY = new Set(['work', 'read', 'play', 'pray', 'bathe', 'cook', 'fish']);
const POSES = new Set(['idle', 'walk', 'ready', 'hit', 'cast', 'hurt', 'sit', 'rest', 'sleep', 'dead', 'bed', 'guard', ...DAILY]);

/** Where hands, feet and hips are. Hands and feet are [the figure's right, its left]; from the side, [near, far], facing left. */
function stance(view, pose, frame, kind) {
  const s = { hip: 0, x: 0, lean: 0, feet: [[-5, 0], [5, 0]], hands: [[-14.6, 40.4], [14.6, 40.4]], weapon: 2.2, eyes: 'open', sway: 0, legs: 'stand' };
  if (view === SIDE) { s.feet = [[1, 0], [-1, 0]]; s.hands = [[1, 42], [-3, 42]]; s.weapon = 2.6; }
  const turn = frame / 6 * Math.PI * 2;
  if (pose === 'idle') {
    if (frame === 1) { s.hip = 0.7; s.hands[0][1] = s.hands[1][1] = 40; }
    if (frame === 2) s.eyes = 'shut';
  } else if (pose === 'walk') {
    const swing = Math.sin(turn);
    s.sway = Math.cos(turn);
    if (view === SIDE) {
      s.lean = -0.05;
      s.hip = -Math.abs(Math.cos(turn)) * 1.8;
      s.feet = [[-Math.cos(turn) * 11, Math.max(0, -swing) * 7], [Math.cos(turn) * 11, Math.max(0, swing) * 7]];
      s.hands = [[Math.cos(turn) * 10, 43 + Math.abs(Math.cos(turn)) * 2], [-Math.cos(turn) * 10, 43]];
    } else {
      s.hip = -Math.abs(swing) * 1.4 + 0.7;
      s.x = swing * 0.9;
      s.feet = [[-4.6, Math.max(0, swing) * 8 - 0.5], [4.6, Math.max(0, -swing) * 8 - 0.5]];
      s.hands = [[-15.4, 40.6 + Math.max(0, -swing) * 4], [15.4, 40.6 + Math.max(0, swing) * 4]];
    }
  } else if (pose === 'ready') {
    s.hip = -1.6;
    if (view === SIDE) Object.assign(s, { feet: [[7, 0], [-8, 0]], hands: [[-10, 50], [-13, 54]], weapon: kind === 'spear' ? 2.9 : 4.1, lean: -0.06 });
    else Object.assign(s, { feet: [[-8, 0], [7, 0]], hands: [[-17, 49], [13, 54]], weapon: view === BACK ? 4.3 : 4.2 });
  } else if (pose === 'hit') {
    s.sway = [0.6, -0.8, -0.4][frame];
    s.hip = [-1, -2.6, -1.6][frame];
    if (view === SIDE) {
      s.feet = [[[8, 0], [10, 0], [9, 0]][frame], [[-5, 0], [-13, 0], [-11, 0]][frame]];
      s.lean = [0.12, -0.2, -0.14][frame];
      if (kind === 'bow') { s.hands = [[[-6, 60], [7, 63], [9, 62]][frame], [-23, 62]]; s.weapon = Math.PI; s.lean = 0.04; }
      else if (SWINGS.has(kind)) { s.hands = [[[9, 87], [-22, 64], [-17, 42]][frame], [-9, 50]]; s.weapon = [5.3, 3.5, 2.5][frame]; }
      else { s.hands = [[[9, 55], [-26, 59], [-18, 57]][frame], [[-14, 58], [4, 52], [-6, 54]][frame]]; s.weapon = Math.PI; }
    } else {
      const down = view === FRONT ? 1 : -1;
      s.feet = [[-9, 0], [8, frame ? -1 : 1]];
      if (kind === 'bow') { s.hands = [[[-6, 58], [-13, 63], [-14, 62]][frame], [7, 60 - down * 3]]; s.weapon = down * 1.35; }
      else if (SWINGS.has(kind)) { s.hands = [[[-19, 85], [-9, 52 + (down < 0 ? 14 : 0)], [7, 46 + (down < 0 ? 16 : 0)]][frame], [15, 50]]; s.weapon = [4.35, down > 0 ? 1.9 : 4.4, down > 0 ? 0.75 : 5.6][frame]; }
      else { s.hands = [[[-16, 54], [-6, down > 0 ? 45 : 70], [-9, 50]][frame], [[12, 55], [15, 50], [13, 52]][frame]]; s.weapon = down * 1.65; }
    }
  } else if (pose === 'cast') {
    const lift = frame ? 3 : 0;
    s.hip = lift * 0.3;
    s.sway = frame ? 0.5 : -0.5;
    if (view === SIDE) Object.assign(s, { hands: [[-17, 72 + lift], [-19, 66 + lift]], weapon: 4.5, feet: [[5, 0], [-6, 0]] });
    else Object.assign(s, { hands: [[-19, 74 + lift], [19, 74 + lift]], weapon: 4.6, feet: [[-6, 0], [6, 0]] });
  } else if (pose === 'hurt') {
    s.eyes = 'pain';
    s.hip = -3;
    if (view === SIDE) Object.assign(s, { lean: 0.28, hands: [[-9, 52], [-13, 58]], feet: [[4, 0], [-9, 0]] });
    else Object.assign(s, { lean: 0.1, hands: [[-19, 56], [17, 62]], feet: [[-8, 0], [7, 1]] });
  } else if (pose === 'sit') {
    s.hip = -18;
    s.legs = 'sit';
    s.eyes = frame === 2 ? 'shut' : 'open';
    if (view === SIDE) Object.assign(s, { x: 5, feet: [[-9, 0], [-11, 0]], hands: [[-6, 45], [-7, 45]] });
    else Object.assign(s, { feet: [[-6, 0], [6, 0]], hands: [[-7, 44], [7, 44]] });
  } else if (pose === 'rest') {
    s.hip = -35;
    s.legs = 'rest';
    s.eyes = frame === 2 ? 'shut' : 'open';
    if (view === SIDE) Object.assign(s, { x: 5, feet: [[-20, 1], [-17, 2]], hands: [[-7, 47], [10, 42]] });
    else Object.assign(s, { feet: [[4, 0], [-4, 1]], hands: [[-12, 44], [12, 44]] });
  } else if (pose === 'guard') {
    if (view === SIDE) Object.assign(s, { hands: [[-13, 54], [-2, 42]], weapon: 4.71 });
    else Object.assign(s, { hands: [[-19, 52], [14.6, 40.4]], weapon: 4.71, feet: [[-7, 0], [7, 0]] });
    if (frame === 2) s.eyes = 'shut';
  } else if (pose === 'fish') {
    if (view === SIDE) Object.assign(s, { hands: [[-13, 53 + frame], [-9, 47 + frame]], weapon: 3.75, feet: [[4, 0], [-5, 0]] });
    else Object.assign(s, { hands: [[-7, 52 + frame], [5, 46 + frame]], weapon: view === FRONT ? 2.05 : 4.3, feet: [[-7, 0], [6, 0]] });
  } else if (pose === 'cook') {
    if (view === SIDE) Object.assign(s, { hands: [[-16 + frame * 4, 55], [-15, 46]], weapon: 2.2 + frame * 0.35 });
    else Object.assign(s, { hands: [[-9 + frame * 5, 54 - frame * 2], [11, 46]], weapon: view === FRONT ? 1.75 - frame * 0.4 : 4.5 });
  } else if (pose === 'work' || pose === 'read') {
    const busy = pose === 'work' ? frame * 3 : 0;
    s.eyes = 'down';
    if (view === SIDE) Object.assign(s, { hands: [[-15 + busy, 56 + busy * 0.5], [-14, 53]] });
    else Object.assign(s, { hands: pose === 'read' ? [[-9, 54], [9, 54]] : [[-6 + busy, 55 + busy * 0.6], [10, 50]] });
  } else if (pose === 'play') {
    s.sway = frame ? 0.5 : -0.5;
    s.eyes = frame === 2 ? 'shut' : 'open';
    if (view === SIDE) Object.assign(s, { hands: [[-7, 49 + frame * 2], [-15, 58]] });
    else Object.assign(s, { hands: [[-5, 47 + frame * 3], [16, 62]] });
  } else if (pose === 'pray') {
    s.eyes = 'shut';
    if (view === SIDE) Object.assign(s, { hands: [[-12, 60], [-12.4, 60]], lean: -0.08 });
    else Object.assign(s, { hands: [[-2.6, 59], [2.6, 59]] });
  } else if (pose === 'bathe') {
    s.eyes = frame === 2 ? 'shut' : 'open';
    s.hands = [[-13, 57 + frame * 2], [13, 57 - frame * 2]];
  } else {          // sleep, dead
    s.eyes = 'shut';
    s.hands = [[-15, 43], [13, 46]];
  }
  return s;
}

/**
 * Paints one frame of one person. `view` is 0 front, 1 side (facing left), 2 back.
 * Poses: idle (3 frames, the last blinks), walk (6), ready, hit (3), cast (2), hurt, sit, rest (on the ground), sleep, bed, dead,
 * and what people do all day (2 frames each): work, cook, fish, read, play, pray, bathe, guard. Unknown poses stand still.
 */
export function paintPerson(c, look, { view = FRONT, pose = 'idle', frame = 0, weapon = null, shield = null, female = !!look.female, mood = null } = {}) {
  c.save();
  if (pose === 'dead' || pose === 'sleep') {   // lying on the ground, head to the left
    c.translate(56, -9);
    c.rotate(-Math.PI / 2);
    view = FRONT;
  } else if (pose === 'bed') view = FRONT;
  else if (pose === 'bathe') { view = FRONT; look = { ...look, outfit: 'swim-wrap' }; }
  else if (!POSES.has(pose)) { pose = 'idle'; frame = 0; }
  const TOOLS = { cook: { kind: 'ladle' }, fish: { kind: 'rod' }, guard: { kind: 'spear' } };
  if (TOOLS[pose]) weapon = pose === 'guard' && weapon?.kind === 'spear' ? weapon : TOOLS[pose];
  else if (DAILY.has(pose)) { if (pose !== 'play' || weapon?.kind !== 'instrument') weapon = pose === 'play' ? { kind: 'instrument', colour: '#c8843c' } : null; shield = null; }
  c.scale(1.04, 1.08);
  const p = pen(c), { fill, line, cel, limb } = p;
  const f = female, extras = look.extras ?? [], has = e => extras.includes(e);
  const skin = look.skin ?? '#f1c7a4', skinDark = mix(skin, SKIN_SHADE, 0.32), a = look.colour ?? '#5b7fd0', b = look.colour2 ?? '#e8d9b0';
  const wear = dressed(look, a, b, f);
  const s = stance(view, pose, frame, weapon?.kind);
  const B = f ? { sh: 10.6, chest: 10.2, waist: 6.9, hip: 10.3, neck: 3, arm: [5.4, 4.8], leg: [7.6, 6] } : { sh: 15.6, chest: 14.4, waist: 11.4, hip: 10.2, neck: 5, arm: [7.6, 6.4], leg: [8.6, 7.4] };
  const finned = has('fish-tail') || has('snake-tail');
  const legs = wear.legs === 'skin' || !wear.legs ? skin : wear.legs, legsShade = legs === skin ? skinDark : undefined;
  const top = 41 + s.hip;                        // height of the hips
  const cos = Math.cos(s.lean), sin = Math.sin(s.lean);
  // The upper body is painted upright in its own frame, then leans around the hips.
  const upper = paint => { c.save(); c.translate(s.x, -top); c.rotate(s.lean); c.translate(0, 41); paint(); c.restore(); };
  // Hands are given on the map's axes; arms are painted in the upper body's frame.
  const hand = i => {
    const [hx, hy] = s.hands[i], x = hx * (f || view === SIDE ? 1 : 1.1) - s.x, y = -hy + top - (s.legs === 'stand' ? 0 : 0);
    const low = s.legs === 'stand' ? y : -hy + 41;
    return [x * cos + low * sin, -x * sin + low * cos - 41];
  };

  /* ---- Legs ---- */
  function leg(i, far) {
    const side = i ? 1 : -1, [fx, lift] = s.feet[i], foot = [fx, -lift - 3];
    const colour = far ? dark(legs, 0.16) : legs, [wide, thin] = B.leg.map(w => w + (wear.baggy ? 2.6 : 0));
    let hip = [s.x + (view === SIDE ? (i ? -0.6 : 0.6) : side * (f ? 4.6 : 4.8)), -top + 2], knee;
    if (s.legs === 'sit') knee = view === SIDE ? [s.x - 14 - i, -top + 3] : [side * 7, -top + 4];
    else if (s.legs === 'rest') knee = view === SIDE ? [s.x - 11, -14 + i * 2] : [side * 16, -6];
    else knee = view === SIDE ? joint(hip, foot, 18.4, 1) : [(hip[0] + foot[0]) / 2 + side * 0.4, (hip[1] + foot[1]) / 2];
    limb([hip, knee, foot], [wide, thin], colour, legsShade);
    if (!wear.boots) return;
    const [high, bootColour] = wear.boots, tone = far ? dark(bootColour, 0.16) : bootColour;
    const along = (from, to, d) => { const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1; return [from[0] + (to[0] - from[0]) * d / l, from[1] + (to[1] - from[1]) * d / l]; };
    if (high > 5) limb([foot, along(foot, knee, Math.min(high - 4, 17))], thin + 1.2, tone);
    if (high > 17 && s.legs === 'stand' && bootColour === STEEL) cel(oval(knee[0] - (view === SIDE ? 1 : 0), knee[1], 4.2, 4.6), STEEL, { line: 1.1 });
    if (view === SIDE) cel(curve([[fx + 4, -lift - 5.5], [fx + 4.4, -lift, 1], [fx - 9.5, -lift, 1], [fx - 9, -lift - 3], [fx - 3, -lift - 6]]), tone, { line: 1.2 });
    else cel(oval(fx, -lift - 2.4, 4.6, view === FRONT ? 4 : 3.4), tone, { line: 1.2 });
    if (wear.bootFur || high > 12) {
      const cuff = along(foot, knee, Math.min(high - 3, 17));
      cel(box(cuff[0] - 5, cuff[1] - 2, 10, wear.bootFur ? 5 : 3, 1.6), wear.bootFur ?? light(bootColour, 0.25), { line: 1 });
    }
  }

  /** Mermaids and lamias stand on a tail instead of legs. */
  function fin() {
    const scale = has('fish-tail') ? b : a, sw = s.sway * 2, low = s.legs !== 'stand' ? 14 : 0;
    if (has('fish-tail')) {
      const fx = view === SIDE ? 21 : 15 + sw;
      const fluke = curve([[fx - 5, -5], [fx + 9, -17], [fx + 22, -21, 1], [fx + 17, -9], [fx + 24, 2, 1], [fx + 9, 1], [fx - 4, 0]]);
      cel(fluke, light(scale, 0.25), { paint: () => { for (let i = 0; i < 4; i++) line([[fx - 2, -3], [fx + 22, -18 + i * 6]], dark(scale), 1, 0.5); } });
      const tail = view === SIDE
        ? curve([[-7, -46 + low], [-9, -30 + low * 0.7], [-6, -12], [2, 0], [15, 1], [21, -4], [14, -8], [8, -16], [9, -30 + low * 0.7], [7, -46 + low]])
        : curve([[-10, -46 + low], [-12, -34 + low * 0.7], [-9, -14], [-2, 0], [9, 1], [15 + sw, -4], [9, -9], [8, -18], [12, -34 + low * 0.7], [10, -46 + low]]);
      cel(tail, scale, { hi: 0.3, paint: () => scaly(scale, -14, -44, 16, 0) });
    } else {
      const coil = (y, rx, ry, k) => cel(oval(view === SIDE ? 5 : 1, y, rx, ry), dark(scale, k), { paint: () => scaly(scale, -26, y - ry, 28, y + ry) });
      cel(curve([[14, -4], [27 + sw, -9], [33 + sw, -19], [35 + sw, -15], [30 + sw, -3], [15, 3]]), scale);
      coil(-5, 23, 7.5, 0.12);
      coil(-13, 17, 7, 0.05);
      const rise = view === SIDE ? [[-8, -46], [-9, -32], [-5, -16], [6, -11], [13, -18], [9, -32], [7, -46]] : [[-10, -46], [-12, -34], [-10, -18], [0, -11], [10, -18], [12, -34], [10, -46]];
      cel(curve(rise.map(([x, y]) => [x, y + (y < -30 ? low : 0)])), scale, { paint: () => { scaly(scale, -14, -46, 14, -10); if (view !== BACK) fill(oval(view === SIDE ? -9 : 0, -28, 5, 19), light(scale, 0.5), 0.8); } });
    }
  }
  function scaly(colour, x0, y0, x1, y1) {
    for (let y = y0, row = 0; y < y1; y += 4.2, row++) for (let x = x0 + (row % 2) * 2.6; x < x1; x += 5.2) line(curve([[x - 2.4, y], [x, y + 2.6], [x + 2.4, y]], true), dark(colour, 0.4), 0.8, 0.55);
  }

  /* ---- Clothes below the waist ---- */
  function skirt([high, flare, colour, o = {}] = wear.skirt, open = 0) {
    const waist = -49, w = B.waist + 0.6, h = B.hip + 1.4, sw = s.sway * (43 - high) * 0.09, drop = s.legs === 'stand' ? 0 : 41 - top;
    const hem = s.legs === 'rest' ? -1 : -high, shift = s.x, y = v => v + drop;
    let shape;
    if (open === 2 && view !== BACK && s.legs === 'stand') return openRobe(high, flare, colour, o, sw, hem);
    if (s.legs === 'sit') shape = view === SIDE
      ? [[shift - w * 0.8, y(waist)], [shift - 12, y(-44)], [-18, y(-39)], [-19, Math.max(hem, -19), 1], [-6, Math.max(hem, -19) + 1, 1], [0, y(-34)], [shift + h, y(-33)], [shift + w * 0.7, y(waist)]]
      : both([[-w, y(waist)], [-h - 2, y(-41)], [-13.5, y(-32)], [-12.5 - flare * 0.3, Math.max(hem, -16), 1], [-3, Math.max(hem, -16) + 1.5]]);
    else if (s.legs === 'rest') shape = both([[-w, y(waist)], [-h - 2, y(-42)], [-20 - flare * 0.4, -8], [-22 - flare * 0.4, -1], [-9, 3]]);
    else if (view === SIDE) {
      const stride = Math.abs(s.feet[0][0] - s.feet[1][0]) * 0.32 * Math.min(1, (45 - high) / 26);
      const fx = -B.hip * 0.75 - flare * 0.7 - stride, bx = B.hip * 0.85 + flare + stride + sw;
      shape = [[shift - w * 0.72, waist - s.hip], [shift - h * 0.72, -41 - s.hip], [fx, hem, 1], [(fx + bx) / 2, hem + 1.8], [bx, hem - 0.6, 1], [shift + h * 0.9, -40 - s.hip], [shift + w * 0.72, waist - s.hip]];
    } else shape = [[shift - w, waist - s.hip], [shift - h, -41 - s.hip], [-h - flare + sw, hem, 1], [sw - 5, hem + 2], [sw + 5, hem + 2], [h + flare + sw, hem, 1], [shift + h, -41 - s.hip], [shift + w, waist - s.hip]];
    const path = curve(shape), wide = h + flare + 8;
    if (open && view === FRONT && s.legs === 'stand') {   // a coat: only its two sides
      for (const k of [-1, 1]) cel(curve([[k * (w - 2) + shift, waist], [k * h + shift, -41], [k * (h + flare + 1) + sw, hem, 1], [k * 5.4 + sw, hem + 1, 1], [k * 3.6 + shift, -42]]), colour, { paint: () => o.trim && line([[k * 4.6 + shift, -46], [k * 6.4 + sw, hem + 1]], o.trim, 2) });
      return;
    }
    cel(path, colour, { hi: 0.16, paint: () => {
      const fold = dark(colour, 0.34), n = view === SIDE ? 2 : 3;
      if (f) for (let i = -n; i <= n; i++) if (i || view === SIDE) line([[shift + i * w / n * 0.7, y(waist) + 6], [i * wide / n * 0.72 + sw, hem + 3]], fold, 1.1, 0.5);
      if (o.panel && view !== BACK) {
        const px = view === SIDE ? -w - 1 : 0;
        const panel = curve([[px - 3 + shift, y(waist), 1], [px + 3 + shift, y(waist), 1], [px + 5.4 + sw, hem + 3, 1], [px - 5.4 + sw, hem + 3, 1]]);
        fill(panel, o.panel);
        line(panel, dark(o.panel, 0.45), 0.9);
      }
      if (o.split && s.legs === 'stand') {
        const sx = view === SIDE ? 1 : 0;
        fill(poly([[sx + shift, y(waist) + 12], [sx - 3 + sw, hem + 4], [sx + 3 + sw, hem + 4]]), dark(colour, 0.6), view === SIDE ? 0.5 : 0.75);
      }
      if (o.trim) {
        const t = o.wideTrim ? 6 : 3.2, y0 = s.legs === 'stand' ? hem - t + 0.6 : Math.max(hem, s.legs === 'sit' ? -16 : -1) - t + 1;
        const band = [[-60, y0], [-10 + sw, y0 + 1.6], [10 + sw, y0 + 1.6], [60, y0], [60, y0 + 16, 1], [-60, y0 + 16, 1]];
        if (s.legs !== 'rest') { fill(curve(band), o.trim); line([[-60, y0], [-10 + sw, y0 + 1.6], [10 + sw, y0 + 1.6], [60, y0]], dark(o.trim, 0.45), 0.8); }
      }
      if (o.stars) for (const [x, v] of [[-9, -22], [8, -26], [-12, -12], [11, -13], [2, -34]]) fill(oval(x + sw * 0.5, v + drop * 0.5, 1.1), o.stars);
      if (o.blooms) for (const [x, v] of [[-7, -34], [6, -29], [-9, -20], [9, -18], [0, -24]]) { fill(oval(x, v + drop * 0.6, 2.3), o.blooms); fill(oval(x, v + drop * 0.6, 0.9), GOLD); }
      if (o.jag && s.legs === 'stand') for (let i = -3; i <= 3; i++) line([[i * wide / 3.4 + sw, hem + 3], [i * wide / 3.4 + sw + 1.5, hem - 4]], ink(colour), 1.1, 0.8);
    } });
  }

  /** A man's long robe: open in front, over a short tunic and trousers. */
  function openRobe(high, flare, colour, o, sw, hem) {
    const side = view === SIDE, w = B.waist + 0.8, h = B.hip + 2, waist = -50 - s.hip, x = s.x, under = o.panel ?? dark(colour, 0.38);
    cel(curve(side ? [[x - w * 0.72, waist], [x - h * 0.74, -40], [x - h * 0.8, -31, 1], [x + 4, -30, 1], [x + 4, waist]] : both([[-w + 1, waist], [-h + 1, -41], [-h + 0.6, -31, 1], [-3, -30]]).map(([q, y, k]) => [q + x, y, k])), under, { line: 1.1 });
    const stride = side ? Math.abs(s.feet[0][0] - s.feet[1][0]) * 0.22 : 0;
    const trimmed = (edge, from, to) => () => { line([[from, hem - 0.4], [to, hem - 0.4]], o.trim ?? dark(colour, 0.2), 4.4); line(edge, o.trim ?? dark(colour, 0.2), 2.6); line([[(from + to) / 2, -44], [(from + to) / 2 + sw, hem - 4]], dark(colour, 0.36), 1.1, 0.6); };
    if (side) { const edge = [[x - 1.5, waist], [x - 1.5, -40], [1 - stride * 0.5, hem]]; cel(curve([...edge.map(([q, y]) => [q, y, 1]), [x + h * 0.86 + stride + sw, hem - 0.4, 1], [x + h * 0.9, -40], [x + w * 0.74, waist]]), colour, { hi: 0.16, paint: trimmed(edge, 1 - stride, x + h + stride + sw + 2) }); return; }
    for (const k of [-1, 1]) { const edge = [[k * 3.4 + x, waist], [k * 5 + x, -40], [k * 6.6 + sw, hem + 1]]; cel(curve([...edge.map(([q, y]) => [q, y, 1]), [k * (h + flare) + sw, hem, 1], [k * h + x, -41], [k * w + x, waist]]), colour, { hi: 0.16, paint: trimmed(edge, k * 5 + sw, k * (h + 3) + sw) }); }
  }

  /* ---- The upper body ---- */
  const torsoPath = () => view === SIDE
    ? curve(f ? [[-3, -70], [-6.6, -66], [-8.8, -60.5], [-6, -54], [-5, -49], [-6.8, -39], [7.4, -38], [5, -49], [6.4, -60], [5, -68], [2, -70.5]]
      : [[-3, -71], [-8, -66], [-9.2, -59], [-7.6, -49], [-7.4, -39], [7.4, -38], [6.8, -49], [8, -60], [6, -68.5], [2, -71]])
    : curve(both(f ? [[-3, -71.5], [-B.sh, -67.5], [-B.sh + 0.6, -61], [-B.chest, -58], [-B.waist, -50], [-B.hip, -41], [-B.hip + 1, -37]]
      : [[-4.4, -72], [-B.sh, -68], [-B.sh + 0.5, -61], [-B.chest + 0.4, -56], [-B.waist, -48], [-B.hip, -41], [-B.hip + 1, -37]]));

  function torso() {
    const main = wear.top, front = view === FRONT, side = view === SIDE;
    const path = torsoPath();
    cel(path, main, { hi: 0.12, paint: () => {
      if (wear.stripes) for (let y = -68; y < -40; y += 4.6) line([[-20, y], [20, y]], wear.stripes, 1.8);
      if (wear.check) for (let i = -16; i < 18; i += 5) { line([[i, -75], [i, -36]], dark(main, 0.4), 1.4, 0.5); line([[-18, i - 55], [18, i - 55]], light(main, 0.6), 1.4, 0.6); }
      if (wear.mail) for (let y = -70; y < -38; y += 3) for (let x = -15 + (y % 2) * 1.5; x < 16; x += 3) line(oval(x, y, 1.1), dark(main, 0.45), 0.7, 0.6);
      if (f && !side && view === FRONT) line([[-7.5, -58.5], [-3.5, -56.6], [0, -57.8], [3.5, -56.6], [7.5, -58.5]], dark(main, 0.4), 1, 0.55);
      if (wear.neck && front) { fill(curve([[-5.4, -73, 1], [5.4, -73, 1], [0, f ? -64.5 : -65.5]]), wear.neck); line([[-5.4, -72], [0, f ? -64.5 : -65.5], [5.4, -72]], ink(main), 0.9); fill(curve([[-3.4, -74, 1], [3.4, -74, 1], [0, -68.4]]), skin); }
      if (wear.vest) {
        const v = wear.vest;
        if (front) for (const k of [-1, 1]) cel(curve([[k * 4.6, -73, 1], [k * 20, -72, 1], [k * 18, -36, 1], [k * 2, -36, 1], [k * 2, -56]]), v, { line: 1 });
        else if (side) cel(curve([[-5, -73, 1], [12, -73, 1], [12, -36, 1], [-6, -36, 1], [-6, -56]]), v, { line: 1 });
        else fill(path, v);
      }
      if (wear.coat) {
        const v = wear.coat[1], trim = wear.coat[2];
        if (front) for (const k of [-1, 1]) { cel(curve([[k * 3, -74, 1], [k * 20, -74, 1], [k * 18, -36, 1], [k * 4.4, -36, 1], [k * 4.6, -58]]), v, { line: 1 }); line([[k * 3.6, -72], [k * 5, -58], [k * 4.8, -38]], trim, 1.7); }
        else if (side) { cel(curve([[-5.6, -73, 1], [12, -73, 1], [12, -36, 1], [-5, -36, 1], [-6, -56]]), v, { line: 1 }); line([[-5.6, -72], [-6, -57], [-5, -38]], trim, 1.7); }
        else { fill(path, v); line([[0, -52], [0, -37]], dark(v, 0.45), 1); }
      }
      if (wear.tabard) {
        const v = wear.tabard, w = side ? 0 : 7.4;
        if (!side) { cel(curve([[-w, -74, 1], [w, -74, 1], [w - 0.8, -50], [w + 0.6, -36, 1], [-w - 0.6, -36, 1], [-w + 0.8, -50]]), v, { line: 1 }); if (front) emblem(0, -59, 0.8); }
        else fill(poly([[-12, -74], [-4, -74], [-3, -36], [-12, -36]]), v);
      }
      if (wear.bib) {
        if (!side) { fill(box(-7, front ? -60 : -56, 14, 30, 2), wear.bib); line(box(-7, front ? -60 : -56, 14, 30, 2), ink(wear.bib), 1); for (const k of [-1, 1]) line([[k * 5.4, -60], [k * 6.6, -72]], wear.bib, 3); fill(oval(-5, -58, 1.1), GOLD); fill(oval(5, -58, 1.1), GOLD); }
        else { fill(poly([[-12, -60], [-3, -58], [0, -48], [12, -50], [12, -36], [-12, -36]]), wear.bib); line([[-4, -60], [0, -72]], wear.bib, 3); }
      }
      if (wear.wrap && front) { fill(poly([[-4, -73], [1, -73], [9, -50], [5, -48]]), wear.wrap, 0.95); fill(poly([[4.5, -73], [0.5, -73], [-2.4, -67]]), wear.wrap); }
      if (wear.panelTop) fill(box(-3, -74, 6, 40), wear.panelTop);
      if (wear.buttons && front) for (let y = -66; y < -44; y += 5) for (const k of wear.stripes ? [-1, 1] : [0]) fill(oval(k * 7, y, 1.15), wear.buttons);
      if (wear.lace && front) for (let y = -64; y < -51; y += 3.6) { line([[-2.6, y], [2.6, y + 3]], wear.lace, 1); line([[2.6, y], [-2.6, y + 3]], wear.lace, 1); }
      if (wear.strap) { line(side ? [[-7, -53], [6, -71]] : [[view === BACK ? 12 : -12, -72], [view === BACK ? -11 : 11, -46]], ink(wear.strap), 4); line(side ? [[-7, -53], [6, -71]] : [[view === BACK ? 12 : -12, -72], [view === BACK ? -11 : 11, -46]], wear.strap, 2.6); if (front) fill(box(-1.8, -61.4, 3.6, 3.6, 0.6), GOLD); }
    } });
    if (wear.plate) {
      const m = wear.plate;
      if (!side) cel(curve(both([[-4.6, -71, 1], [-B.sh + 1.6, -67], [-B.chest - 0.4, -59], [-B.waist - 0.8, -51.5], [-3, -48]])), m, { hi: 0.7, deep: 0.4, paint: () => {
        if (wear.tabard && front) { fill(box(-5.4, -76, 10.8, 40), wear.tabard); line([[-5.4, -72], [-5.4, -46]], ink(wear.tabard), 0.9); line([[5.4, -72], [5.4, -46]], ink(wear.tabard), 0.9); emblem(0, -59, 0.8); }
        else line([[0, -71], [0, -48]], dark(m, 0.45), 1);
        if (!wear.tabard && (f || front)) line(f ? [[-9, -60], [-4, -56], [0, -58], [4, -56], [9, -60]] : [[-13, -56.4], [0, -55], [13, -56.4]], dark(m, 0.4), 1);
      } });
      else cel(curve([[-3, -71], [-8, -66], [-10.2, -60], [-7, -50], [5.6, -49], [7.6, -60], [5, -69]]), m, { hi: 0.7, deep: 0.4 });
    }
    if (wear.quiver && view !== FRONT) {
      const [qx, qy, turn] = view === BACK ? [3, -60, 0.5] : [8, -62, 0.25];
      c.save(); c.translate(qx, qy); c.rotate(turn);
      for (const [x, k] of [[-2.4, '#e8604c'], [0.6, LINEN], [3, '#e8604c']]) { line([[x, -10], [x, -17]], WOOD, 1.2); fill(oval(x, -17, 1.6, 3), k); line(oval(x, -17, 1.6, 3), ink(k), 0.7); }
      cel(box(-5, -11, 10, 24, 3), LEATHER, { paint: () => fill(box(-6, -7, 12, 3), GOLD) });
      c.restore();
    }
  }
  const emblem = (x, y, k) => { fill(poly([[x, y - 6 * k], [x + 4.5 * k, y], [x, y + 6 * k], [x - 4.5 * k, y]]), GOLD); fill(oval(x, y, 1.7 * k), dark(a, 0.4)); };
  const cross = (x, y, k, colour) => { for (const [w, o] of [[2.8, ink(colour)], [1.9, colour]]) { line([[x, y - 5 * k], [x, y + 7 * k]], o, w * k); line([[x - 4 * k, y - 1.4 * k], [x + 4 * k, y - 1.4 * k]], o, w * k); } };

  function belts() {
    if (f) return beltsAt();
    c.save(); c.translate(0, 2.6); beltsAt(); c.restore();   // a man's belt sits on his hips
  }
  function beltsAt() {
    const side = view === SIDE, front = view === FRONT, w = side ? B.waist * 0.8 + 0.6 : B.waist + 1, y = -48.5;
    const band = (h, colour) => cel(curve([[-w, y - h / 2, 1], [0, y - h / 2 + (side ? 0 : 1)], [w, y - h / 2, 1], [w + 0.7, y + h / 2, 1], [0, y + h / 2 + (side ? 0 : 1)], [-w - 0.7, y + h / 2, 1]]), colour, { line: 1.1, dx: -0.6, dy: -1 });
    if (wear.apron) {
      const v = wear.apron;
      const hang = wear.skirt?.[0] < 20 ? -wear.skirt[0] - 6 : -21;
      if (front && s.legs === 'stand') cel(curve([[-6.4, -62, 1], [6.4, -62, 1], [6, -49], [9.6, -40], [11 + s.sway, hang], [0, hang + 3], [-11 + s.sway, hang], [-9.6, -40], [-6, -49]]), v, { paint: () => { line([[-10, hang - 1], [0, hang + 1], [10, hang - 1]], dark(v, 0.18), 1); if (v !== LINEN) cel(box(-4, -42, 8, 7, 1.5), light(v, 0.12), { line: 0.9 }); } });
      else if (front) cel(curve([[-6.4, -62, 1], [6.4, -62, 1], [6, -49], [9, -40], [9, -31], [-9, -31], [-9, -40], [-6, -49]]), v);
      else if (side && s.legs === 'stand') cel(curve([[-7.4, -62, 1], [-3, -61, 1], [-1, -49], [-1, hang, 1], [-9.5 - (wear.skirt?.[1] ?? 0) * 0.6, hang, 1], [-6.6, -49]]), v);
      if (front) for (const k of [-1, 1]) line([[k * 5.8, -61.5], [k * 4.6, -71]], v === LINEN ? dark(v, 0.12) : v, 2.2);
      if (view === BACK) { band(3, v); for (const k of [-1, 1]) cel(curve([[0, -48.5], [k * 7, -52], [k * 7.5, -46]]), v, { line: 1 }); line([[-1, -47], [-3, -36]], v, 2.6); line([[1, -47], [4, -37]], v, 2.6); }
    }
    if (wear.sash) {
      band(6, wear.sash);
      if (!side) { const k = view === BACK ? 0 : -5; cel(curve([[k, -46], [k - 4 + s.sway, -28], [k + 1 + s.sway, -27], [k + 2.4, -46]]), wear.sash, { line: 1 }); cel(oval(k, -47.5, 2.6, 2.2), wear.sash, { line: 1 }); if (view === BACK) for (const q of [-1, 1]) cel(curve([[0, -48], [q * 7.5, -53], [q * 8, -45]]), wear.sash, { line: 1 }); }
    } else if (wear.belt && !(wear.apron === LINEN)) {
      band(3.8, wear.belt);
      if (front) { fill(box(-2.6, y - 2, 5.2, 4.8, 1), ink(GOLD)); fill(box(-1.9, y - 1.4, 3.8, 3.6, 0.8), GOLD); }
    }
    if (wear.pouches) for (const [x, h] of side ? [[2, 7]] : [[8.4, 7.5], [-9.4, 5.5]]) cel(box(x - 3, -47, 6, h, 1.6), LEATHER, { line: 1, paint: () => line([[x - 3, -44], [x + 3, -44]], dark(LEATHER, 0.5), 1) });
    if (wear.vials && view !== BACK) for (const [x, k] of side ? [[-1, '#f0719a'], [3, '#6fe0a0']] : [[-7, '#f0719a'], [-3.4, '#6fe0a0'], [6, '#7ab8ff']]) { cel(box(x - 1.4, -47, 2.8, 6.4, 1.3), k, { line: 0.9 }); fill(box(x - 0.9, -48, 1.8, 1.6), WOOD); }
    if (wear.coins) { band(3.4, wear.coins); for (let x = -w; x <= w; x += 3) cel(oval(x, -44 + (side ? 0 : 1.4 - Math.abs(x) * 0.12), 1.6), wear.coins, { line: 0.7 }); }
  }

  function arm(i, far) {
    const side = i ? 1 : -1, from = view === SIDE ? [far ? -1.5 : 1, -66] : [side * (B.sh - 1.6), -66], to = hand(i);
    const away = view === SIDE ? 1 : -side * (view === BACK && to[1] < -66 ? -1 : 1);
    const elbow = joint(from, to, f ? 12.9 : 13.3, view === SIDE ? -1 : away);
    const [kind, cloth, cuff] = wear.sleeve, tone = k => far ? dark(k, 0.18) : k;
    const [wide, thin] = B.arm;
    limb([from, elbow, to], [wide, thin], tone(skin), skinDark);
    if (has('scales')) for (let t = 0.2; t < 1; t += 0.25) fill(oval(elbow[0] + (to[0] - elbow[0]) * t, elbow[1] + (to[1] - elbow[1]) * t, 1.3), mix(skin, a, 0.6));
    const at = t => [elbow[0] + (to[0] - elbow[0]) * t, elbow[1] + (to[1] - elbow[1]) * t], mid = [(from[0] + elbow[0]) / 2, (from[1] + elbow[1]) / 2];
    if (wear.glove) {
      limb([at(0.3), to], thin + 0.8, tone(wear.glove));
      if (wear.wraps) for (const t of [0.4, 0.6, 0.8]) { const [x, y] = at(t); line([[x - 2.6, y - 0.6], [x + 2.6, y + 0.8]], dark(wear.glove, 0.4), 0.8); }
    }
    if (kind === 'short') limb([from, mid], wide + 1.8, tone(cloth));
    else if (kind === 'rolled') { limb([from, elbow], wide + 1.6, tone(cloth)); limb([[elbow[0] - 0.1, elbow[1]], elbow], wide + 2.6, tone(light(cloth, 0.3))); }
    else if (kind === 'puff') { limb([from, mid], wide + 1.4, tone(cloth)); cel(oval((from[0] + mid[0]) / 2, (from[1] + mid[1]) / 2 + 0.6, wide * 0.86, wide * 0.95), tone(cloth), { hi: 0.3 }); const [x, y] = mid; cel(oval(x, y + 2, wide * 0.62, 1.8), tone(cuff ?? cloth), { line: 1 }); }
    else if (kind === 'long') { limb([from, elbow, at(wear.glove ? 0.45 : 0.8)], [wide + 1.4, thin + 1.4], tone(cloth)); if (cuff) limb([at(0.72), at(0.8)], thin + 2.8, tone(cuff)); }
    else if (kind === 'wide' || kind === 'sheer') {
      const d = Math.hypot(to[0] - elbow[0], to[1] - elbow[1]) || 1, open = f ? 6.6 : 5.2, nx = -(to[1] - elbow[1]) / d, ny = (to[0] - elbow[0]) / d, e = at(0.86), droop = kind === 'sheer' ? 2 : 4.6;
      if (kind === 'sheer') c.globalAlpha = 0.99;
      const bell = curve([from.map((v, k) => v + (k ? -3.4 : side * 0)), [elbow[0] + nx * 4.4, elbow[1] + ny * 4.4], [e[0] + nx * open, e[1] + ny * open + droop * 0.5, 1], [e[0] - nx * open, e[1] - ny * open + droop, 1], [elbow[0] - nx * 4.4, elbow[1] - ny * 4.4]]);
      cel(bell, tone(cloth), { paint: () => { if (cuff) { line([[e[0] + nx * 8, e[1] + ny * 8 + droop * 0.4], [e[0] - nx * 8, e[1] - ny * 8 + droop]], cuff, 4.4); } } });
    }
    cel(oval(to[0], to[1], f ? 2.9 : 3.5), tone(wear.glove ?? skin), { shade: wear.glove ? undefined : skinDark, line: 1.1 });
    if (wear.pauldron && (i === 0 || wear.pauldron[1] > 1)) {
      const m = wear.pauldron[0];
      cel(curve([[from[0] - 6.4, from[1] + 3.4], [from[0] - 5.4, from[1] - 3.6], [from[0], from[1] - 6], [from[0] + 5.4, from[1] - 3.6], [from[0] + 6.4, from[1] + 3.4], [from[0], from[1] + 5]]), tone(m), { hi: 0.6, deep: 0.4, paint: () => line([[from[0] - 7, from[1] + 1], [from[0], from[1] + 2.8], [from[0] + 7, from[1] + 1]], GOLD, 1.5) });
    }
    return to;
  }
  function held(i, far) {
    if (i === 0 && pose === 'play') {
      c.save(); c.translate(...(view === SIDE ? [-8, -50] : [-3, -48])); c.rotate(view === SIDE ? Math.PI + 0.7 : -0.62); c.scale(0.94, 0.94); paintWeapon(c, weapon); c.restore();
    } else if (i === 0 && weapon && !(view === SIDE && far)) {
      const [x, y] = weapon.kind === 'bow' ? hand(view === SIDE ? 1 : 0) : hand(0);
      c.save(); c.translate(x, y); c.rotate(s.weapon - s.lean);
      paintWeapon(c, weapon, pose === 'hit' && weapon.kind === 'bow' ? frame : -1);
      c.restore();
    }
    if (i === 1 && shield && weapon?.kind !== 'bow') {
      const [x, y] = hand(1);
      if (view === SIDE) cel(oval(x - 3, y - 2, 4, 11), shield.colour ?? STEEL, { hi: 0.4 });
      else { c.save(); c.translate(x, y - 1); c.scale(0.62, 0.62); paintShield(c, shield); c.restore(); }
    }
  }

  /** A book in both hands, or a list and a quill. */
  function papers() {
    if (view === BACK || (pose !== 'read' && pose !== 'work')) return;
    if (view === SIDE) { cel(poly([[-13, -55], [-23, -62], [-21, -65], [-11, -58]]), pose === 'read' ? '#a8443c' : '#c89a62', { line: 1.1 }); if (pose === 'work') line([[-15 + frame * 3, -57], [-9 + frame * 3, -70]], '#fffaf0', 2.2); return; }
    if (pose === 'read') { cel(poly([[-12, -59], [0, -56], [12, -59], [12, -47], [0, -44], [-12, -47]]), '#a8443c', { line: 1.2 }); line([[0, -56], [0, -44]], ink('#a8443c'), 1.2); line([[-11, -60], [0, -57.4], [11, -60]], LINEN, 1.8); return; }
    cel(box(-2, -57, 15, 13, 1.4), '#c89a62', { line: 1.1 }); fill(box(0, -55.6, 11, 10, 0.6), '#fffaf0'); for (const y of [-53, -50.4, -47.8]) line([[1.6, y], [9, y]], '#8a7a90', 0.8);
    line([[-5 + frame * 3, -55], [-9 + frame * 3, -69]], ink('#fffaf0'), 3.2); line([[-5 + frame * 3, -55], [-9 + frame * 3, -69]], '#fffaf0', 1.8);
  }

  /* ---- Things worn on the shoulders and back ---- */
  function shoulders() {
    const front = view === FRONT, side = view === SIDE;
    if (wear.stole) for (const k of side ? [0] : [-1, 1]) {
      if (view === BACK) { cel(curve([[-8, -71], [0, -67], [8, -71], [6, -73], [-6, -73]]), wear.stole, { line: 1 }); break; }
      const low = wear.skirt?.[0] < 12 ? -20 : wear.robe ? -27 : -36;
      cel(curve(side ? [[-6, -71], [-8.6, -60], [-7, -48], [-9, low], [-5, low], [-3.4, -48], [-4, -60], [-1, -71]] : [[k * 3.6, -72], [k * 4, -60], [k * 3, -48], [k * 4, low, 1], [k * 8.4, low, 1], [k * 7, -48], [k * 8.4, -60], [k * 7.6, -71]]), wear.stole, { line: 1, paint: () => { if (!side) { line([[k * 3, low + 4 - 2], [k * 9, low + 2]], GOLD, 2.4); cross(k * 6, -40, 0.42, GOLD); } } });
    }
    if (wear.mantle) {
      const [m, , trim] = wear.mantle, w = B.sh + 3.6;
      cel(side ? curve([[-4, -73], [-9.8, -66], [-10, -58, 1], [0, -56], [9.6, -58, 1], [9, -67], [4, -73]]) : curve(both([[-4, -74], [-w + 1, -69], [-w - 0.6, -59, 1], [-6, -56]])), m, { hi: 0.2, paint: () => { if (trim) line(side ? [[-11, -59], [0, -57], [11, -59]] : [[-w - 1, -60], [-6, -57.4], [6, -57.4], [w + 1, -60]], trim, 2); } });
    }
    if (wear.fur) { const m = wear.fur, w = B.sh; const pts = []; for (let i = 0; i < 9; i++) { const t = i / 8 * 2 - 1; pts.push([t * w * (side ? 0.72 : 1), -70 + Math.sqrt(1 - t * t * 0.8) * 5.4 * (view === BACK ? 0.3 : 0.7)]); } for (const [x, y] of pts) fill(oval(x, y, 4.3), ink(m)); for (const [x, y] of pts) fill(oval(x + 0.4, y + 0.4, 3.3), dark(m, 0.16)); for (const [x, y] of pts) fill(oval(x - 0.5, y - 0.6, 2.6), m); }
    if (wear.high) cel(side ? curve([[-5, -76, 1], [5, -78, 1], [5.4, -69], [-6, -68]]) : curve([[-6.4, -77, 1], [front ? 0 : 0, front ? -71 : -78], [6.4, -77, 1], [6.6, -69], [0, -66], [-6.6, -69]]), wear.high, { line: 1.1 });
    if (wear.beads && view !== BACK) for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI; cel(oval(-Math.cos(t) * (side ? 5 : 7.6) - (side ? 1 : 0), -70 + Math.sin(t) * 9, 1.7), '#a8473c', { line: 0.8 }); }
    if (wear.ribbon && view !== BACK) { const x = side ? -6.5 : 0; for (const k of [-1, 1]) cel(curve([[x, -68], [x + k * 5.4, -71], [x + k * 5.4, -65]]), wear.ribbon, { line: 1 }); cel(oval(x, -68, 1.7), wear.ribbon, { line: 0.9 }); }
    if (wear.gem && view !== BACK) { const x = side ? -7.6 : 0; cel(oval(x, -66.5, 2.6, 3), GOLD, { line: 1 }); fill(oval(x, -66.5, 1.5, 1.9), wear.gem); }
    if (wear.cross && !side && front) cross(0, wear.bigCross ? -58 : -60, wear.bigCross ? 1.15 : 0.6, wear.cross);
    const scarf = wear.scarf ?? (has('scarf') ? [b, 1] : null);
    if (scarf) {
      const [m, tail] = scarf;
      if (tail && view !== FRONT) for (const k of tail > 1 ? [0, 1] : [0]) cel(curve([[side ? 5 : k * 5 - 2, -70], [(side ? 16 : 4 + k * 6) + s.sway * 2, -63 + k * 4], [(side ? 26 : 7 + k * 8) + s.sway * 4, -52 - (side ? 6 : 0) + k * 6], [(side ? 27 : 2 + k * 8) + s.sway * 4, -46 - (side ? 6 : 0) + k * 6], [side ? 14 : k * 6, -57 + k * 4], [side ? 4 : -4 + k * 5, -65]]), m, { line: 1.1 });
      cel(side ? curve([[-7, -73], [0, -75], [7, -73], [6.6, -67], [-1, -65.6], [-7.6, -68]]) : curve([[-8, -73.5], [0, -72], [8, -73.5], [8.4, -68], [0, -64.4], [-8.4, -68]]), m, { line: 1.2, paint: () => line([[-8, -69.5], [0, -67.6], [8, -69.5]], dark(m, 0.4), 1) });
      if (view === FRONT) cel(tail ? curve([[4, -67], [9, -56], [7 + s.sway, -46], [2 + s.sway, -47], [2, -60]]) : curve([[-2.6, -66], [0, -58], [2.6, -66]]), m, { line: 1.1 });
    }
  }
  function cape(m = wear.cape) {
    if (!m) return;
    const [high, colour] = m, sw = s.sway * 2.6, hem = s.legs === 'stand' ? -high : Math.min(-high, -2) - 0, side = view === SIDE, lift = s.legs === 'stand' ? 0 : 41 - top;
    const w = B.sh + 1;
    const shape = side ? [[0, -71 + lift], [7, -69 + lift], [11, -56 + lift], [15 + sw + Math.abs(s.sway) * 3, hem, 1], [6 + sw, hem + 1.6], [1, hem, 1], [2, -56 + lift]]
      : [[-w + 2, -70 + lift], [-w - 3, -50 + lift], [-w - 7 + sw, hem, 1], [-5 + sw, hem + 2.4], [6 + sw, hem + 2.4], [w + 7 + sw, hem, 1], [w + 3, -50 + lift], [w - 2, -70 + lift]];
    cel(curve(shape), colour, { hi: view === BACK ? 0.14 : 0, paint: () => {
      for (let i = -2; i <= 2; i++) line([[i * 4 + (side ? 8 : 0), -66 + lift], [i * 8 + sw + (side ? 9 : 0), hem + 2]], dark(colour, 0.42), 1.2, 0.55);
      line([[-40, hem - 1.6], [0, hem + 0.6], [40, hem - 1.6]], light(colour, 0.5), 1.8, 0.9);
    } });
  }
  function wings(near) {
    const kind = ['feather-wings', 'bat-wings', 'dragon-wings'].find(has);
    if (!kind) return;
    const beat = s.sway * 3 + (frame === 1 ? 1 : 0), colour = kind === 'feather-wings' ? '#fbf6ea' : kind === 'bat-wings' ? mix(a, '#4a2d58', 0.6) : b;
    for (const k of view === SIDE ? [near ? 1 : 0.62] : [-1, 1]) {
      c.save();
      c.translate(view === SIDE ? 4 : k * 4, -63 + (41 - top));
      c.scale(view === SIDE ? k * 0.86 : k, view === SIDE ? k : 1);
      c.rotate((view === SIDE ? 0.1 : 0) + beat * 0.02);
      if (kind === 'feather-wings') {
        for (let i = 5; i >= 0; i--) { const t = i / 5, ang = -0.85 + t * 1.75, len = 41 - t * 15; c.save(); c.rotate(ang); cel(curve([[4, -4], [len * 0.6, -5.6], [len, 0], [len * 0.6, 4.6], [4, 4]]), i % 2 ? dark(colour, 0.07) : colour, { line: 1.1, dy: -1 }); c.restore(); }
        cel(curve([[0, 5], [3, -8], [16, -19], [25, -21], [18, -9], [9, 4]]), light(colour, 0.5), { line: 1.1 });
      } else {
        const tips = [[40, -26], [45, -5], [36, 11], [20, 17]];
        const skinPath = curve([[0, 2, 1], [16, -22, 1], [tips[0][0], tips[0][1], 1], [37, -13], [tips[1][0], tips[1][1], 1], [35, 0], [tips[2][0], tips[2][1], 1], [24, 7], [tips[3][0], tips[3][1], 1], [9, 11]]);
        cel(skinPath, colour, { paint: () => tips.forEach(t => line([[16, -22], t], dark(colour, 0.5), 1.6)) });
        line([[0, 2], [16, -22], tips[0]], ink(colour), 4.4); line([[0, 2], [16, -22], tips[0]], light(colour, 0.18), 2.4);
        cel(poly([[14, -22], [17, -30], [19, -21]]), LINEN, { line: 1 });
      }
      c.restore();
    }
  }
  function tail() {
    const kind = ['fox-tail', 'cat-tail', 'wolf-tail', 'dragon-tail'].find(has);
    if (!kind) return;
    c.save();
    c.translate(view === SIDE ? 6 : view === BACK ? 0 : 5, -42 + (41 - top));
    const w = s.sway * 3, hair = look.hair ?? '#a0632e', flip = view === BACK ? 0.85 : 1;
    c.scale(flip, 1);
    if (kind === 'cat-tail') for (const [m, wide] of [[ink(hair), 6], [hair, 3.8]]) line([[0, 0], [11, 5], [20 + w, -2], [20 + w, -14], [25 + w, -20]], m, wide);
    else if (kind === 'dragon-tail') { cel(curve([[-3, -4], [11, 6], [25 + w, 20], [37 + w, 20], [42 + w, 14, 1], [36 + w, 28], [22 + w, 31], [6, 18], [-3, 6]]), b, { hi: 0.2 }); for (let i = 0; i < 4; i++) cel(poly([[8 + i * 7, 3 + i * 5.6], [13 + i * 7, 0 + i * 5], [13 + i * 7, 8 + i * 5]]), light(b, 0.4), { line: 0.9 }); }
    else { const tip = kind === 'fox-tail' ? '#fff5e2' : light(hair, 0.4), big = kind === 'fox-tail' ? 1.12 : 0.9; c.scale(big, big); cel(curve([[-2, -3], [9, 3], [18 + w, 0], [26 + w, -13], [32 + w, -23, 1], [35 + w, -7], [30 + w, 9], [17 + w, 15], [4, 10], [-3, 4]]), hair, { hi: 0.2, paint: () => cel(curve([[21 + w, -8, 1], [26 + w, -2, 1], [31 + w, -5, 1], [37 + w, 2, 1], [40 + w, -30, 1], [24 + w, -30, 1]]), tip, { line: 1 }) }); }
    c.restore();
  }

  /* ---- Put together, from the back to the front ---- */
  // Heads and hair are drawn large, then brought down around the chin: about 3.3 heads to a grown figure.
  const atHead = paint => { c.save(); c.translate(0, -72); c.scale(0.9, 0.9); c.translate(0, 72); paint(); c.restore(); };
  const head = () => atHead(() => paintHead(p, look, { view, f, skin, skinDark, eyes: s.eyes, sway: s.sway, wear, has, a, b, mood }));
  const lower = () => {
    if (finned) return fin();
    leg(1, view === SIDE); leg(0);
  };
  const cloth = () => {
    if (wear.skirt && !finned) skirt();
    if (finned && wear.skirt) { const [, fl, col] = wear.skirt; cel(curve(both([[-B.waist, -50 + 41 - top], [-B.hip - 2 - fl * 0.2, -38 + 41 - top], [-4, -35 + 41 - top]])), col); }
    if (wear.robe && !finned) skirt(wear.robe, 2);
    if (wear.coat && !finned) skirt(f ? [wear.coat[0], 5, wear.coat[1], { trim: wear.coat[2] }] : [Math.max(wear.coat[0], 12), 1.5, wear.coat[1], { trim: wear.coat[2], panel: wear.top, split: 1 }], f ? 1 : 2);
  };
  const backHair = () => atHead(() => paintBackHair(p, look, { view, f, sway: s.sway }));
  if (mood) {   // a bust: the body at a grown person's size against the head, without the legs
    p.thin = 0.42;
    c.save(); c.translate(0, 10); wings(); c.restore();
    c.save(); c.translate(0, -2.4); atHead(() => { p.detail = true; paintBackHair(p, look, { view, f, sway: 0 }); }); c.restore();
    c.save();
    c.translate(0, -71.6);
    c.scale(f ? 1.72 : 1.8, 1.66);
    c.translate(0, 70.4);
    p.thin = 0.26;
    if (wear.pauldron) { torso(); arm(1); arm(0); } else { B.arm = B.arm.map(w => w * 0.86); arm(1); arm(0); torso(); }
    shoulders();
    c.restore();
    p.thin = 0.42;
    c.translate(0, -2.4);
    head();
  } else if (view === FRONT) {
    tail(); wings(); cape();
    upper(backHair);
    lower();
    if (weapon && pose === 'hit' && frame === 0) upper(() => held(0));
    upper(() => { if (wear.skirt || wear.robe || wear.coat) { fill(torsoPath(), wear.top); } });
    cloth();
    upper(() => { torso(); belts(); if (pose === 'play') shoulders(); if (pose === 'play') held(0); arm(1); arm(0); shoulders(); papers(); held(1); head(); if (weapon && pose !== 'play' && !(pose === 'hit' && frame === 0)) { held(0); arm0Hand(); } });
  } else if (view === SIDE) {
    wings(false);
    upper(() => { arm(1, true); held(1, true); });
    if (weapon?.kind === 'bow') upper(() => held(0));
    tail();
    lower();
    upper(() => fill(torsoPath(), wear.top));
    cloth();
    upper(() => { torso(); belts(); });
    cape();
    upper(() => { backHair(); shoulders(); head(); papers(); if (weapon && weapon.kind !== 'bow') held(0); arm(0); });
    wings(true);
  } else {
    if (weapon) upper(() => held(0));
    upper(() => { arm(1); arm(0); held(1); });
    lower();
    upper(() => fill(torsoPath(), wear.top));
    cloth();
    upper(() => { torso(); belts(); });
    cape();
    upper(() => { shoulders(); head(); backHair(); });
    tail(); wings();
  }
  /** Fingers over the grip. */
  function arm0Hand() { const [x, y] = hand(0); cel(oval(x, y, f ? 2.7 : 3.3), wear.glove ?? skin, { shade: wear.glove ? undefined : skinDark, line: 1.1 }); }

  if (pose === 'bathe') {   // everything from the chest down is under the foam
    const foam = [[-25, -40, 10], [-13, -44, 10], [0, -42, 11], [13, -44, 10], [25, -40, 10], [-20, -31, 12], [-6, -33, 13], [8, -33, 13], [21, -31, 12]];
    for (const [x, y, q] of foam) fill(oval(x, y, q + 1.4), ink('#a8d8ec'));
    fill(curve([[-34, -36], [34, -36], [38, -10], [24, 4], [-24, 4], [-38, -10]]), '#7fcfe8');
    line(curve([[-30, -12], [-10, -7], [10, -12], [30, -7]], true), '#e6fbff', 1.8, 0.8); line(curve([[-22, -2], [0, 1], [22, -2]], true), '#e6fbff', 1.6, 0.7);
    for (const [x, y, q] of foam) { fill(oval(x, y, q), '#dff2fb'); fill(oval(x - 1.6, y - 1.8, q * 0.76), '#ffffff'); }
  }
  if (pose === 'bed') {   // tucked in: the blanket hides everything below the shoulders
    cel(curve([[-22, -58, 1], [0, -55], [22, -58, 1], [23, 4, 1], [0, 8], [-23, 4, 1]]), b, { hi: 0.2, paint: () => { fill(box(-30, -62, 60, 10), LINEN); line([[-24, -52], [0, -49], [24, -52]], dark(b, 0.4), 1); for (let i = -1; i < 2; i++) line([[i * 11, -46], [i * 13, 4]], dark(b, 0.35), 1.2, 0.5); } });
  }
  c.restore();
}

/* ---- Heads. Shared measures: chin at -71.5, eyes at -86, crown at -105, hair up to -110. ---- */

const HAIR_SETS = {   // fringe, the mass behind, how far the mass falls
  short: ['sweep', 'nape'], long: ['sweep', 'long'], ponytail: ['part', 'ponytail'], bun: ['part', 'bun'], braid: ['sweep', 'braid'], 'twin-tails': ['bangs', 'twins'], bob: ['bangs', 'bob'],
  curly: ['curls', 'curly'], shaved: ['none', 'none'], wavy: ['part', 'wavy'], hime: ['hime', 'hime'], messy: ['spikes', 'spiky'], beard: ['swept', 'nape'],
};
const MENS_HAIR = {   // the same names in a man's cut; the third entry means short sides, so the ears show
  short: ['quiff', 'nape', 1], long: ['mane', 'mane'], ponytail: ['back', 'tuft', 1], bun: ['back', 'knot', 1], braid: ['back', 'plait', 1], 'twin-tails': ['mane', 'warbraids'], bob: ['combed', 'jaw'],
  curly: ['coils', 'nape', 1], shaved: ['none', 'none'], wavy: ['wave', 'collar'], hime: ['blunt', 'sheet'], messy: ['tousle', 'spiky'], beard: ['parted', 'nape', 1],
};
const hairOf = (look, f) => { const sets = f ? HAIR_SETS : MENS_HAIR; return sets[look.hairStyle] ?? sets.short; };
const COILS = [[-12, -98, 4.6], [12, -98, 4.6], [-10.6, -104, 5.4], [10.6, -104, 5.4], [-4.4, -108, 5.8], [4.4, -108, 5.8], [-6.6, -99.6, 4.6], [0, -101, 5], [6.6, -99.6, 4.6]];
const MENS_TOPS = {   // short sides: the hair on top, its hairline first; then the same from the side
  quiff: [[[13.8, -94, 1], [9.6, -97.6], [5, -99.6, 1], [0, -97.4], [-7, -98.6], [-13.8, -94, 1], [-15.6, -101], [-12.4, -108.6], [-5, -112.6], [4, -113.6], [11, -109.6], [15.4, -101]],
    [[13, -95, 1], [3, -96.6], [-5, -98.4], [-13, -98, 1], [-16.6, -104], [-13, -111.6], [-3, -112], [8, -108.6], [15.4, -100]]],
  back: [[[13.6, -95, 1], [10.6, -100.4, 1], [5, -99.6], [0, -98, 1], [-5, -99.6], [-10.6, -100.4, 1], [-13.6, -95, 1], [-15, -101], [-9.6, -108.4], [0, -110.8], [9.6, -108.4], [15, -101]],
    [[14, -95, 1], [3, -96.6], [-5, -100], [-12.4, -98.4, 1], [-11, -106], [-3, -110], [7, -109], [15.2, -101]]],
  parted: [[[13.8, -93.6, 1], [11, -99, 1], [6.4, -101.6, 1], [1, -98.4], [-6, -97], [-11, -98.6, 1], [-13.8, -93.6, 1], [-15.6, -100], [-11.6, -108], [-2, -111.6], [7, -110.6], [13, -106.6], [15.6, -100]],
    [[13, -94.6, 1], [3, -96], [-5, -98.6], [-12.8, -97.8, 1], [-14.4, -104], [-9, -110.4], [2, -111], [10, -107], [15.6, -99.6]]],
};
const FRINGES = {     // from the right temple to the left one
  mane: [[15.8, -80, 1], [14.6, -89], [12, -97], [6.6, -100.4], [0.6, -103.4, 1], [-6, -100.4], [-11.6, -97.4], [-14.4, -89], [-15.8, -80, 1]],
  combed: [[16.2, -76, 1], [14.8, -88], [12.4, -96], [6, -102.6, 1], [0, -97.6], [-7, -96.4], [-12.8, -91.4], [-14.6, -84], [-16.2, -76, 1]],
  wave: [[16, -81, 1], [14.6, -90], [12, -97.4], [5, -102, 1], [2, -97.4], [-3.4, -95.6], [-7.4, -97.8], [-11.6, -95], [-14.4, -88], [-16, -81, 1]],
  blunt: [[16.4, -78, 1], [13.6, -78, 1], [13.2, -88], [12.6, -94, 1], [0, -93.4, 1], [-12.6, -94, 1], [-13.2, -88], [-13.6, -78, 1], [-16.4, -78, 1]],
  tousle: [[16, -84, 1], [14, -93, 1], [11.4, -89.6, 1], [9, -98, 1], [5, -92, 1], [2.4, -99, 1], [-2.6, -91.6, 1], [-6, -98.6, 1], [-10, -90.6, 1], [-13, -95, 1], [-16, -84, 1]],
  sweep: [[16.4, -80, 1], [13.6, -88], [11, -94], [4, -98, 1], [-2, -93], [-8, -90.4], [-13.4, -89], [-14.6, -84], [-16.6, -78, 1]],
  part: [[16.4, -79, 1], [14.2, -87], [10.4, -94], [2, -101, 1], [-8, -95], [-13.6, -88], [-16.4, -79, 1]],
  bangs: [[16.6, -77, 1], [14.4, -87], [11, -90.6, 1], [8, -93.4, 1], [5.6, -90, 1], [2.4, -93, 1], [-1, -89.8, 1], [-4.4, -93, 1], [-8, -90, 1], [-11, -93, 1], [-13.6, -89], [-16.6, -77, 1]],
  hime: [[17, -66, 1], [12.4, -66, 1], [13, -80], [12.6, -90.6, 1], [0, -90, 1], [-12.6, -90.6, 1], [-13, -80], [-12.4, -66, 1], [-17, -66, 1]],
  curls: [[17, -80], [14, -86], [12.8, -92], [8.6, -91.6], [6, -95.6], [1.6, -93], [-3, -95.6], [-6.4, -91.4], [-11, -93], [-13.6, -87], [-17, -80]],
  spikes: [[17, -78, 1], [14, -88, 1], [11.6, -84, 1], [9, -94, 1], [5, -87.6, 1], [2, -95, 1], [-3, -88, 1], [-6, -95, 1], [-10, -86.6, 1], [-12.4, -92, 1], [-17, -78, 1]],
  swept: [[15.8, -83, 1], [14, -92], [8, -98.6], [0, -100], [-8, -98.6], [-14, -92], [-15.8, -83, 1]],
};

function strands(p, hair, points) {
  if (p.detail) {   // a portrait gets many fine hairs between the drawn ones
    for (let i = 0; i + 1 < points.length; i++) for (let k = 1; k < 7; k++) {
      const t = k / 7, one = points[i], two = points[i + 1];
      p.line(one.map(([x, y], j) => { const q = two[Math.min(j, two.length - 1)]; return [x + (q[0] - x) * t, y + (q[1] - y) * t + (k % 3) * 0.8]; }), k % 3 ? dark(hair, 0.3) : light(hair, 0.42), 0.9, k % 3 ? 0.5 : 0.65);
    }
  }
  for (const s of points) p.line(s, dark(hair, 0.42), 0.9, 0.6);
}

/** The hair that hangs behind the head. Painted before the body from the front, and last from behind. */
function paintBackHair(p, look, { view, f, sway }) {
  const { cel, line, fill } = p, hair = look.hair ?? '#7a4a2c', [fringe, mass, short] = hairOf(look, f), w = sway * 1.6;
  const o = { hi: 0.22, deep: 0.34 }, tie = f ? '#e8604c' : DARKLEATHER;
  const falls = (points, folds) => cel(curve(points), hair, { ...o, paint: () => strands(p, hair, folds) });
  if (view === SIDE) {
    if (fringe === 'coils') return;
    if (mass === 'mane' || mass === 'warbraids') falls([[-1, -102], [12, -103], [17.6, -91], [17.4 + w, -76], [13 + w, -62, 1], [6 + w, -64], [4, -74], [3, -84]], [[[11, -94], [13, -80], [11 + w, -66]], [[7, -90], [9, -78], [8 + w, -67]]]);
    else if (mass === 'collar') falls([[-1, -102], [13, -104], [19, -92], [16.6, -82], [19.6 + w, -73], [12 + w, -67, 1], [5, -73], [3, -84]], [[[12, -94], [12, -82], [14 + w, -72]]]);
    else if (mass === 'sheet') falls([[-1, -102], [13, -103], [17.4, -90], [16.6 + w, -57, 1], [6 + w, -57, 1], [4, -70], [3, -84]], [[[12, -92], [12 + w, -60]]]);
    else if (mass === 'jaw') falls([[-3, -102], [12, -104], [17.8, -92], [17, -80], [12, -72, 1], [4, -74], [1, -84]], [[[12, -96], [12, -76]]]);
    else if (mass === 'tuft') { falls([[12, -103], [19, -106], [26 + w, -98], [27 + w * 1.6, -84], [23 + w * 2, -74, 1], [19 + w, -86], [15, -96]], [[[18, -101], [22 + w, -92], [23 + w * 2, -79]]]); cel(oval(14.4, -100.6, 2.6, 3.4), tie, { line: 1 }); }
    else if (mass === 'knot') { cel(oval(13.4, -107.4, 5.6, 5.4), hair, o); line([[10, -108], [13.6, -104.6], [17.4, -107]], dark(hair, 0.4), 1); line([[8.6, -104.6], [11.6, -101.8]], tie, 2.4); }
    else if (mass === 'plait') braid(p, hair, [[14.4, -84], [16.4 + w * 0.3, -77], [16.6 + w * 0.6, -70], [16 + w, -63]], tie, 0.8);
    else if (mass === 'long') falls([[-1, -102], [12, -103], [18, -90], [18 + w, -68], [17 + w, -48], [11 + w, -43, 1], [7 + w, -49], [3, -66], [2, -84]], [[[12, -92], [13, -70], [11 + w, -48]], [[7, -88], [8, -68], [10 + w, -52]]]);
    else if (mass === 'wavy') falls([[-1, -102], [13, -104], [20, -90], [18, -78], [22 + w, -66], [18 + w, -55], [20 + w, -45], [9 + w, -42], [8, -54], [3, -66], [2, -84]], [[[13, -92], [12, -76], [15, -62], [12, -47]]]);
    else if (mass === 'hime') falls([[-1, -102], [13, -103], [17.6, -90], [17 + w, -44, 1], [5 + w, -44, 1], [3, -66], [2, -84]], [[[12, -92], [12 + w, -46]], [[8, -88], [8.4 + w, -46]]]);
    else if (mass === 'bob') falls([[-3, -102], [12, -104], [18.6, -92], [18, -78], [13, -71], [3, -72], [0, -84]], [[[12, -96], [13, -76]]]);
    else if (mass === 'curly') cloudy(p, hair, [[9, -101, 9], [16, -92, 9], [16, -81, 9], [9, -74, 8]]);
    else if (mass === 'ponytail') { falls([[11, -103], [19, -104], [27 + w, -92], [27 + w * 2, -72], [21 + w * 2, -57, 1], [18 + w, -72], [15, -92]], [[[17, -99], [22 + w, -84], [21 + w * 2, -62]]]); cel(oval(13, -101, 3, 3.6), tie, { line: 1 }); }
    else if (mass === 'bun') { cel(oval(13, -106, 8, 7.6), hair, o); line([[8, -108], [13, -102], [19, -105]], dark(hair, 0.4), 1); line([[5, -113], [22, -99]], GOLD, 1.7); }
    else if (mass === 'braid') braid(p, hair, [[12, -78], [15 + w * 0.4, -70], [16 + w * 0.7, -62], [16 + w, -54], [15 + w, -47]], tie);
    else if (mass === 'twins') { falls([[4, -80], [12, -80], [18 + w, -66], [16 + w * 1.6, -46, 1], [9 + w, -58], [5, -72]], [[[9, -76], [13 + w, -62], [15 + w, -50]]]); cel(oval(7.6, -79, 3, 2.6), tie, { line: 1 }); }
    else if (mass === 'spiky') falls([[4, -105, 1], [16, -109, 1], [15, -101, 1], [22, -99, 1], [18, -92, 1], [22, -85, 1], [15, -84, 1], [13, -76, 1], [6, -84]], []);
    else if (mass === 'nape') falls([[4, -100], [14, -98], [16.4, -88], [12, -77, 1], [6, -78], [4, -88]], []);
    return;
  }
  const over = view === BACK;   // seen from behind it lies over the back
  if (over && fringe === 'coils') { cloudy(p, hair, [[-10, -103, 6.4], [10, -103, 6.4], [0, -107, 7], [-5.4, -96, 6], [5.4, -96, 6], [0, -100, 6]]); return; }
  if (mass === 'mane' || mass === 'warbraids') falls(both([[-6, -107], [-16.4, -99], [-17.4, -84], [-19 + w * 0.4, -72], [-15 + w, -61, 1], [-5 + w, -62]]), over ? [[[-9, -96], [-10, -80], [-9 + w, -66]], [[0, -98], [w, -66]], [[9, -96], [10, -80], [9 + w, -66]]] : []);
  else if (mass === 'collar') falls(both([[-6, -108], [-17, -101], [-18.6, -89], [-16, -80], [-19.4 + w * 0.6, -71], [-13 + w, -65.6, 1], [-5 + w, -67]]), over ? [[[-9, -98], [-10, -84], [-7, -70]], [[1, -98], [-1, -84], [2, -70]], [[10, -96], [9, -82], [11, -70]]] : []);
  else if (mass === 'sheet') falls(both([[-6, -107], [-16.4, -98], [-17, -82], [-16.6 + w * 0.6, -57, 1], [-6, -56]]), over ? [[[-9, -96], [-9, -59]], [[0, -98], [0, -59]], [[9, -96], [9, -59]]] : []);
  else if (mass === 'jaw') falls(both([[-6, -107], [-16.8, -100], [-18, -87], [-16.4, -75, 1], [-7, -73]]), over ? [[[-9, -98], [-9, -76]], [[0, -100], [0, -75]], [[9, -98], [9, -76]]] : []);
  else if (mass === 'tuft') {
    if (over) { falls([[-4, -101], [4, -101], [7 + w * 0.5, -90], [5 + w, -78], [1 + w * 1.6, -70, 1], [-5 + w, -80], [-7, -91]], [[[-1, -97], [w, -76]]]); cel(oval(0, -101, 4, 2.6), tie, { line: 1 }); }
    else { falls([[3, -107], [9, -115], [18, -114], [23 + w, -104], [21 + w, -92, 1], [16, -103]], [[[9, -110], [17, -109], [20 + w, -98]]]); cel(oval(6, -109.4, 2.8, 2.6), tie, { line: 1 }); }
  } else if (mass === 'knot') { const y = over ? -101 : -113; cel(oval(0, y, 6, 5.2), hair, o); line([[-4, y - 1.6], [0, y + 2.4], [4, y - 1.6]], dark(hair, 0.4), 1); line([[-4, y + 4.6], [4, y + 4.6]], tie, 2.2); }
  else if (mass === 'plait') { if (over) braid(p, hair, [[0, -84], [w * 0.4, -77], [w * 0.7, -70], [w, -63]], tie, 0.8); }
  else if (mass === 'long') falls(both([[-6, -107], [-17, -98], [-19, -80], [-17 + w * 0.4, -60], [-13 + w, -45, 1], [-5 + w, -48]]), over ? [[[-9, -92], [-9, -52]], [[0, -94], [w, -50]], [[9, -92], [9, -52]]] : []);
  else if (mass === 'wavy') falls(both([[-6, -108], [-18, -100], [-20, -86], [-17, -75], [-22 + w, -64], [-18 + w, -53], [-20 + w, -44], [-7 + w, -44]]), over ? [[[-9, -96], [-11, -80], [-8, -64], [-11, -48]], [[2, -96], [0, -80], [3, -64], [0, -48]], [[11, -94], [9, -78], [12, -62], [9, -48]]] : []);
  else if (mass === 'hime') falls(both([[-6, -107], [-16.6, -98], [-17.4, -80], [-17 + w * 0.6, -44, 1], [-6, -43]]), over ? [[[-9, -94], [-9, -45]], [[0, -96], [0, -45]], [[9, -94], [9, -45]]] : []);
  else if (mass === 'bob') falls(both([[-6, -108], [-17.4, -100], [-20, -86], [-17.4, -73], [-8, -70]]), over ? [[[-9, -98], [-10, -73]], [[0, -100], [0, -72]], [[9, -98], [10, -73]]] : []);
  else if (mass === 'curly') cloudy(p, hair, [[0, -106, 11], [-12, -102, 10], [12, -102, 10], [-18, -91, 9.6], [18, -91, 9.6], [-17, -79, 9], [17, -79, 9], [-9, -73, 7], [9, -73, 7], ...(over ? [[0, -90, 13], [-8, -82, 9], [8, -82, 9], [0, -76, 8]] : [])]);
  else if (mass === 'ponytail') {
    if (over) { falls([[-4, -103], [4, -103], [8, -92], [7 + w, -72], [2 + w * 2, -55, 1], [-6 + w, -72], [-8, -92]], [[[-2, -98], [-2 + w, -66]], [[3, -98], [3 + w, -66]]]); cel(oval(0, -102, 4.6, 3), tie, { line: 1 }); }
    else { falls([[4, -108], [14, -111], [23, -102], [25 + w, -86], [21 + w, -68, 1], [16, -84]], [[[13, -106], [20, -94], [20 + w, -76]]]); cel(oval(8, -107, 3.4, 3), tie, { line: 1 }); }
  } else if (mass === 'bun') { const y = over ? -101 : -111; cel(oval(0, y, 9, 8), hair, o); line([[-6, y - 2], [0, y + 4], [6, y - 2]], dark(hair, 0.4), 1); line([[-12, y - 4], [12, y + 2]], GOLD, 1.8); fill(oval(-12, y - 4, 1.8), '#ff8fb4'); }
  else if (mass === 'braid') { if (over) braid(p, hair, [[0, -78], [w * 0.4, -70], [w * 0.7, -62], [w, -54], [w, -46]], tie); }
  else if (mass === 'twins') for (const k of [-1, 1]) { falls([[k * 12, -82], [k * 18, -80], [k * 23 + w, -66], [k * 20 + w * 1.6, -46, 1], [k * 15 + w, -58], [k * 11, -72]], [[[k * 16, -76], [k * 19 + w, -62], [k * 19 + w, -51]]]); cel(oval(k * 14.6, -80.6, 3, 2.6), tie, { line: 1 }); }
  else if (mass === 'spiky') falls([[-17, -78, 1], [-22, -86, 1], [-18, -90, 1], [-23, -99, 1], [-15, -101, 1], [-13, -111, 1], [-5, -107, 1], [0, -114, 1], [6, -107, 1], [14, -111, 1], [15, -101, 1], [23, -98, 1], [18, -90, 1], [22, -84, 1], [16, -77, 1], [5, over ? -74 : -80, 1], [-6, over ? -74 : -80, 1]], []);
  else if (mass === 'nape' && !over && !short) falls(both([[-15, -92], [-16, -80], [-9, -76]]), []);
}
function braid(p, hair, links, tie, k = 1) {
  links.forEach(([x, y], i) => p.cel(oval(x, y, (5.4 - i * 0.5) * k, 5.2 * Math.max(k, 0.7)), hair, { hi: 0.25, deep: 0.34, paint: () => p.line([[x - 5, y - 3], [x, y + 2], [x + 5, y - 3]], dark(hair, 0.42), 1) }));
  const [x, y] = links.at(-1);
  p.cel(oval(x, y + 5, 2.8 * k, 2), tie, { line: 1 });
  p.cel(curve([[x - 2 * k, y + 6], [x - 4 * k, y + 12, 1], [x, y + 11], [x + 4 * k, y + 12, 1], [x + 2 * k, y + 6]]), hair, { line: 1 });
}
function cloudy(p, colour, balls) {
  for (const [x, y, r] of balls) p.fill(oval(x, y, r + 1.2), ink(colour));
  for (const [x, y, r] of balls) p.fill(oval(x, y, r), dark(colour, 0.32));
  for (const [x, y, r] of balls) p.fill(oval(x - 1.4, y - 1.4, r * 0.8), colour);
  for (const [x, y, r] of balls) p.line(oval(x - 1.6, y - 1.8, r * 0.44), light(colour, 0.35), 1.2, 0.35);
}

const FACE = [   // half an outline: a man's square jaw, a woman's
  [[0, -106], [-12.4, -101.6], [-15.4, -90], [-14.9, -80.4], [-11.8, -73.6], [-5.4, -69.8], [0, -69.4]],
  [[0, -106], [-12, -101.6], [-15.2, -90], [-13.6, -80.6], [-7, -73.4], [-1.6, -71.4]],
];

function paintHead(p, look, { view, f, skin, skinDark, eyes, sway, wear, has, a, b, mood }) {
  const { cel, fill, line } = p, c = p.c, hair = look.hair ?? '#7a4a2c', iris = look.eyes ?? '#4a7ab0';
  const [fringe, mass, short] = hairOf(look, f), side = view === SIDE, skinny = { shade: skinDark };
  const bald = look.hairStyle === 'shaved', bristle = mix(skin, hair, short ? 0.72 : 0.55);
  /** Cropped hair at both temples, thin at the ears. */
  const sides = () => cel(curve([[-15.6, -82, 1], [-16, -93], [-12, -103], [0, -107.4], [12, -103], [16, -93], [15.6, -82, 1], [14, -83, 1], [13.4, -91], [11.4, -97.4, 1], [5, -100], [-5, -100], [-11.4, -97.4, 1], [-13.4, -91], [-14, -83, 1]]), bristle, { line: 1 });
  // Neck
  const neck = (f ? 6.4 : 10.4) * (mood ? f ? 1.22 : 1.42 : 1);
  if (view !== BACK) cel(box(side ? f ? -3.6 : -5 : -neck / 2, -77, side ? f ? 7.6 : 10.6 : neck, mood ? 11.4 : 9.4, 2), skinDark, { line: 1, shade: mix(skin, SKIN_SHADE, 0.5) });
  // Far animal ear and round human ears lie under the hair
  if (!side && view === FRONT && !has('cat-ears') && !has('fox-ears') && !has('wolf-ears') && !has('rabbit-ears')) for (const k of [-1, 1]) if (!has('elf-ears')) cel(oval(k * 15, -85, 2.8, 3.8), skin, { ...skinny, line: 1.1 });

  if (side) {
    const profile = !f ? [[-11, -100], [-13.8, -93], [-14, -89], [-17, -83.6], [-14.8, -81.6], [-14.6, -78.4], [-14.8, -73], [-12, -70.4], [-6, -70.4], [4, -74.6], [11, -80], [15, -90], [10, -102], [-1, -106]] : [[-11, -100], [-13.6, -93], [-13.4, -88.6], [-16.4, -84], [-14.6, -81.8], [-14, -78.4], [-12.4, -73.6], [-7.4, -72], [2, -75.6], [11, -80], [15, -90], [10, -102], [-1, -106]];
    cel(curve(profile), skin, { ...skinny, dx: -3, dy: -1 });
  } else if (view === FRONT) {
    cel(curve(both(FACE[f ? 1 : 0])), skin, { ...skinny, dx: -1.6, dy: -2.2 });
  } else cel(curve(both([[0, -106], [-13, -101], [-15.6, -89], [-12, -78], [-4, -74]])), skin, skinny);

  if (mood) paintFineFace(p, { f, mood, iris, skin, skinDark, hair, beard: look.hairStyle === 'beard', scales: has('scales') ? a : null });
  else if (view !== BACK) paintFace(p, { side, f, eyes, iris, skin, skinDark, hair, beard: look.hairStyle === 'beard', scales: has('scales') ? a : null });

  /* Hair over the head */
  const o = { hi: 0.24, deep: 0.34 };
  if (bald) {
    if (side) cel(curve([[-11, -99], [-2, -107], [10, -103.4], [15.6, -92], [13, -80, 1], [8, -84], [6, -92], [-4, -97.6]]), bristle, { line: 1.1 });
    else if (!f && view === FRONT) sides();
    else cel(curve(view === FRONT ? [[-15.4, -86, 1], [-15, -95], [-9, -104], [0, -107], [9, -104], [15, -95], [15.4, -86, 1], [12.4, -94], [0, -99.6], [-12.4, -94]] : both([[0, -107], [-13, -102], [-16, -89], [-12, -78], [-5, -75]])), bristle, { line: 1.1 });
  } else if (short) {   // cropped sides that taper into sideburns, the scalp showing through, and the longer hair on top
    if (side) cel(curve([[-10.6, -99], [0, -106], [10, -103], [15.8, -92], [13.4, -79, 1], [8.4, -82], [6, -90], [1.6, -90], [0.4, -81, 1], [-1.8, -90], [-4, -97]]), bristle, { line: 1 });
    else if (view === FRONT) sides(); else cel(curve(both([[0, -107], [-13, -102], [-16, -89], [-12.4, -78], [-5, -75.4]])), bristle, { line: 1 });
    const top = MENS_TOPS[fringe]?.[side ? 1 : 0];
    if (!top) { if (view !== BACK) cloudy(p, hair, side ? [[-10.6, -101, 4.8], [-5, -105, 5.6], [2, -106.4, 5.8], [9, -104, 5.8], [13.4, -98, 5], [5, -99.6, 5], [-2, -99.6, 4.6]] : COILS); }
    else cel(curve(view === BACK ? both([[0, -111], [-12, -106], [-16.2, -95, 1], [-12.4, -92, 1], [-10.4, -87.4, 1], [-7, -90, 1], [-4.6, -85, 1], [-1.6, -88.6, 1], [0, -84.6, 1]]) : top), hair, { ...o, paint: () => {
      const to = fringe === 'parted' ? 7 : 1;   // hairs run from the parting, or straight back
      strands(p, hair, view === BACK ? [[[0, -110], [-8, -101], [-9, -93]], [[0, -110], [0, -91]], [[0, -110], [8, -101], [9, -93]]]
        : side ? [[[-12, -99], [-6, -105], [4, -108]], [[-6, -98.6], [1, -103], [10, -104]], [[2, -97], [7, -100], [14, -99]]]
        : [[[-12, -96], [-11, -103], [to - 5, -110]], [[-7, -98], [-6, -104], [to - 2, -110]], [[-2, -98], [-1, -104], [to, -110]], [[4, -99], [4, -104], [to, -110]], [[9, -97], [10, -103], [to + 2, -109]]]);
      if (fringe === 'parted' && view === FRONT) line([[6.4, -101], [7.4, -106], [6, -111]], bristle, 1.6);
      shine(p, hair, side);
    } });
  } else if (side) {
    const edge = { mane: [[4, -78, 1], [2, -90], [-4, -98], [-12.8, -99, 1]], combed: [[4, -74, 1], [1, -88], [-6, -95.4], [-13.6, -95.4, 1]], wave: [[4, -80, 1], [1, -90], [-6, -95], [-14, -95.4, 1]], blunt: [[4, -78, 1], [-1.6, -78, 1], [-2, -88], [-4, -93.8, 1], [-14.4, -93.6, 1]], tousle: [[4, -81, 1], [1, -91, 1], [-3, -88, 1], [-7, -96, 1], [-12, -89.6, 1], [-14.2, -96, 1]], sweep: [[4, -80], [1, -88], [-4, -94], [-10, -90], [-14.6, -86, 1]], part: [[5, -80], [2, -90], [-6, -97], [-13.6, -96, 1]], bangs: [[4, -76, 1], [0, -88], [-5, -91, 1], [-9, -88.6, 1], [-14.6, -89, 1]], hime: [[4, -66, 1], [-2, -66, 1], [-2, -84], [-4, -90.4, 1], [-14.4, -90.4, 1]], curls: [[4, -80], [0, -87], [-5, -91], [-10, -89], [-15, -91]], spikes: [[4, -80, 1], [0, -88, 1], [-4, -84, 1], [-8, -92, 1], [-14, -84, 1], [-14.6, -93, 1]], swept: [[4, -82], [2, -92], [-6, -98.6], [-12.4, -99, 1]] }[fringe];
    const crown = mass === 'spiky' ? [[-13, -106, 1], [-7, -112, 1], [0, -109, 1], [8, -113, 1], [14, -104], [17.4, -92], [14, -80, 1]] : [[-13.4, -103], [-6, -109.6], [5, -109.6], [14.4, -103], [17.4, -91], [14, -79, 1], [8, -78]];
    cel(curve([...edge, ...crown]), hair, { ...o, paint: () => { strands(p, hair, [[[-4, -108], [-8, -100], [-9, -93]], [[4, -108], [8, -98], [8, -84]], [[0, -109], [0, -98], [2, -90]]]); shine(p, hair, side); } });
    if (!has('elf-ears') && !['cat-ears', 'fox-ears', 'wolf-ears', 'rabbit-ears'].some(has) && fringe !== 'hime' && !['bob', 'curly', 'jaw', 'sheet'].includes(mass)) cel(oval(3.6, -85, 2.9, 4), skin, { ...skinny, line: 1.1 });
  } else if (view === FRONT) {
    const crown = mass === 'spiky' ? [[-18, -92, 1], [-20, -101, 1], [-13, -102, 1], [-10, -111, 1], [-3, -108, 1], [3, -114, 1], [8, -107, 1], [16, -109, 1], [15, -100, 1], [20, -95, 1]] : mass === 'curly' ? [[-18.6, -90], [-17, -101], [-9, -110], [0, -112.6], [9, -110], [17, -101], [18.6, -90]] : [[-17.4, -90], [-15.6, -101], [-8, -108.6], [0, -110.4], [8, -108.6], [15.6, -101], [17.4, -90]];
    cel(curve([...FRINGES[fringe], ...crown]), hair, { ...o, paint: () => { strands(p, hair, fringe === 'part' || fringe === 'mane' ? [[[2, -104], [-7, -101], [-13, -93]], [[3, -104], [9, -101], [14, -92]], [[1, -108], [-10, -106], [-16, -95]]] : [[[4, -107], [-3, -101], [-7, -92]], [[6, -107], [9, -100], [13, -90]], [[3, -109], [-9, -105], [-14, -93]], [[4, -106], [2, -100], [2, -94]]]); shine(p, hair); } });
    if (mass === 'braid') braid(p, hair, [[13, -74], [13.6 + sway * 0.4, -67], [13.6 + sway * 0.7, -60], [13 + sway, -53]], '#e8604c');
    if (mass === 'warbraids') for (const k of [-1, 1]) braid(p, hair, [[k * 15.4, -79], [k * 16.2, -73.6], [k * 16.4 + sway * 0.4, -68], [k * 16 + sway * 0.7, -62.6]], DARKLEATHER, 0.56);
    if (fringe === 'sweep' && mass === 'long') for (const k of [-1, 1]) cel(curve([[k * 14.6, -90], [k * 17.6, -84], [k * 16.6, -70], [k * 13.6, -58, 1], [k * 13.6, -72]]), hair, { line: 1.1 });
    if (mass === 'wavy') for (const k of [-1, 1]) cel(curve([[k * 14, -90], [k * 19, -83], [k * 15.6, -74], [k * 18, -65], [k * 12.6, -54, 1], [k * 13, -66], [k * 12.6, -76]]), hair, { line: 1.1, hi: 0.2 });
  } else if (!bald) {
    const crown = mass === 'spiky' ? null : mass === 'curly' ? null : both([[0, -110.4], [-15, -102], [-17.6, -90], [-14.4, mass === 'nape' ? -78 : -76], [-6, -73.4]]);
    if (crown) cel(curve(crown), hair, { ...o, paint: () => { strands(p, hair, [[[0, -109], [-8, -98], [-10, -80]], [[0, -109], [8, -98], [10, -80]], [[0, -109], [0, -78]]]); shine(p, hair); } });
  }

  if (mass === 'plait' && view === FRONT) braid(p, hair, [[14.6, -73], [15.4 + sway * 0.4, -67], [15.4 + sway * 0.7, -61]], DARKLEATHER, 0.72);
  // A man's ears lie over his short hair
  const animal = ['elf-ears', 'cat-ears', 'fox-ears', 'wolf-ears', 'rabbit-ears'].some(has);
  if (!f && (short || bald) && view !== BACK && !animal) for (const k of side ? [1] : [-1, 1]) {
    const x = side ? 3.8 : k * 15.9;
    cel(oval(x, -85.2, side ? 3 : 2.7, 4.3), skin, { ...skinny, line: 1.1 });
    line([[x + k * 0.9, -87.4], [x - k * 0.5, -85.4], [x + k * 0.5, -83.4]], skinDark, 1);
  }

  /* What sits on the head */
  const pair = paint => { for (const k of side ? [1] : [-1, 1]) { c.save(); if (side) c.translate(6, 0); c.scale(k, 1); paint(); c.restore(); } };
  if (has('elf-ears')) pair(() => cel(side ? curve([[-5, -84], [-4, -89], [10, -95, 1], [2, -83], [-2, -80]]) : curve([[13.4, -88], [17, -90], [28, -95, 1], [21, -84], [14.4, -81]]), skin, { ...skinny, line: 1.1 }));
  for (const [name, w, h, inner] of [['cat-ears', 8.4, 13, '#f4a9a0'], ['fox-ears', 8.6, 17, '#fff1dc'], ['wolf-ears', 8, 15, '#d8c8c0']]) if (has(name)) pair(() => {
    const x = side ? -3 : 10;
    cel(curve([[x - w * 0.75, -103], [x - w * 0.1, -105 - h * 0.55], [x + w * 0.35, -103 - h, 1], [x + w * 0.85, -105 - h * 0.3], [x + w * 0.62, -96]]), hair, { hi: 0.2 });
    if (view !== BACK) fill(curve([[x - w * 0.3, -103], [x + w * 0.3, -100 - h * 0.75, 1], [x + w * 0.48, -99]]), inner);
  });
  if (has('rabbit-ears')) pair(() => { const x = side ? -2 : 6.6; cel(curve([[x - 3.4, -104], [x - 3, -122], [x + 1.4, -135], [x + 5.6, -122], [x + 4, -103]]), look.hair ? light(hair, 0.35) : LINEN, { hi: 0.2 }); if (view !== BACK) fill(curve([[x - 1, -106], [x - 0.6, -122], [x + 1.6, -130], [x + 3.4, -121], [x + 2, -106]]), '#f6b3b0'); });
  if (has('horns')) pair(() => { const x = side ? -4 : 9; cel(curve([[x - 3, -103], [x + 2, -112], [x + 9, -117], [x + 12, -125, 1], [x + 15, -114], [x + 9, -106], [x + 4, -100]]), '#5c4a5e', { hi: 0.4, paint: () => { for (let i = 0; i < 3; i++) line([[x + i * 3, -112 - i * 2], [x + 5 + i * 3, -104 - i * 4]], '#3a2c40', 1); } }); });
  if (has('antlers')) pair(() => { const x = side ? -2 : 7; for (const [m, w] of [[ink(WOOD), 4.4], ['#c99a63', 2.6]]) { line([[x, -104], [x + 5, -116], [x + 15, -122], [x + 17, -132]], m, w); line([[x + 5, -116], [x + 2, -127]], m, w); line([[x + 12, -121], [x + 23, -122]], m, w); } });
  if (has('leaves')) for (const [x, y, r] of side ? [[-10, -104, -0.6], [-2, -110, 0], [7, -109, 0.5], [13, -101, 1]] : [[-14, -102, -0.9], [-7, -109, -0.4], [1, -112, 0.1], [9, -109, 0.6], [15, -101, 1.1]]) { c.save(); c.translate(x, y); c.rotate(r); cel(curve([[0, 4, 1], [-4.4, -2], [0, -9, 1], [4.4, -2]]), y % 2 ? '#7cc05a' : '#5da648', { line: 1, paint: () => line([[0, 4], [0, -7]], '#e4f3b0', 0.8) }); c.restore(); }
  if (has('flower') && view !== BACK) blossom(p, side ? 2 : 12, -101, 5, '#ff87a8');
  if (has('circlet') && view !== BACK) { const m = [[side ? -14 : -15, -94], [side ? -6 : 0, side ? -96 : -92.6], [side ? 6 : 15, side ? -98 : -94]]; line(m, ink(GOLD), 3); line(m, GOLD, 1.7); cel(oval(side ? -13.4 : 0, side ? -94 : -92.4, 2, 2.6), '#68d0ff', { line: 0.9 }); }
  if (has('crown')) { const y = -106; cel(poly(side ? [[-9, y], [-11, y - 10], [-5, y - 5], [-1, y - 12], [4, y - 5], [9, y - 10], [9, y + 1]] : [[-11, y + 1], [-13, y - 9], [-6.6, y - 4], [0, y - 13], [6.6, y - 4], [13, y - 9], [11, y + 1]]), GOLD, { hi: 0.6 }); fill(oval(0, y - 3, 1.8), '#e8506a'); fill(oval(-7, y - 2, 1.3), '#5fc4ff'); fill(oval(7, y - 2, 1.3), '#5fc4ff'); }
  if (has('halo')) { for (const [m, w] of [['#e0a52e', 4.2], ['#ffeb9a', 2.2]]) { c.strokeStyle = m; c.lineWidth = w; c.stroke(oval(side ? 2 : 0, -120, 13, 4.2)); } }
  if (has('witch-hat')) hatWitch(p, a, b, side);
  if (has('hood')) cel(side ? curve([[-12, -101, 1], [-4, -112], [9, -112], [20, -100], [19, -82], [11, -70], [3, -72], [6, -86], [0, -97]]) : view === BACK ? curve(both([[0, -116], [-15, -108], [-20, -92], [-17, -76], [-8, -68]])) : curve([[-16, -72, 1], [-20.4, -88], [-15.4, -106], [0, -116], [15.4, -106], [20.4, -88], [16, -72, 1], [14.6, -90], [9, -100], [0, -103], [-9, -100], [-14.6, -90]]), a, { hi: 0.16 });
  if (!has('hood') && !has('witch-hat') && !has('crown')) paintHat(p, wear, view, a, b);
  if (has('glasses') && view !== BACK) { for (const x of side ? [-11] : [-6.3, 6.3]) { fill(oval(x, -85.6, side ? 2.8 : 4.6, 4.4), '#dff4ff', 0.3); line(oval(x, -85.6, side ? 2.8 : 4.6, 4.4), '#5a3b38', 1.3); } if (!side) line([[-1.8, -86.4], [1.8, -86.4]], '#5a3b38', 1.3); else line([[-8, -86], [3, -87]], '#5a3b38', 1.2); }
}
const shine = (p, hair, side) => p.line(side ? [[-9, -100], [-1, -103.4], [9, -101]] : [[-10.6, -99.4], [-4, -102.4], [4, -102.4], [10, -99.6]], light(hair, 0.62), 2, 0.55);
function blossom(p, x, y, r, colour) {
  for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283 - 1.57; p.cel(oval(x + Math.cos(t) * r * 0.62, y + Math.sin(t) * r * 0.62, r * 0.52), colour, { line: 0.9, dx: -0.5, dy: -0.5 }); }
  p.fill(oval(x, y, r * 0.34), '#ffe27a');
}
function hatWitch(p, a, b, side) {
  const { cel, line } = p;
  cel(oval(0, -102, 28, 7), a, { hi: 0.12 });
  cel(curve([[-14, -103, 1], [-10, -116], [-2, -130], [side ? 14 : 12, -139, 1], [side ? 12 : 11, -131], [10, -118], [14, -103, 1], [0, -99]]), a, { hi: 0.14, paint: () => { line([[-16, -106], [0, -102.6], [16, -106]], b, 5); line([[2, -128], [9, -127]], dark(a, 0.5), 1); } });
  cel(box(side ? -13 : -3, -107, 6, 6, 1), GOLD, { line: 1 });
}
function paintHat(p, wear, view, a, b) {
  const { cel, fill, line } = p, side = view === SIDE, kind = wear.hat;
  if (kind === 'cap') { cel(side ? curve([[-13, -101], [-8, -112], [5, -114], [15, -106], [14, -99], [0, -101]]) : curve(both([[0, -115], [-12, -111], [-16, -102], [-8, -99.6]])), a, { hi: 0.2 }); if (view !== BACK) cel(side ? curve([[-9, -103], [-20, -99], [-18, -97], [-6, -99.4]]) : curve([[-11, -102], [0, -104], [11, -102], [9, -97], [0, -95.6], [-9, -97]]), dark(a, 0.2), { line: 1.2 }); fill(oval(side ? 3 : 0, -114.6, 2), b); }
  else if (kind === 'plume') { cel(side ? curve([[-18, -103], [-6, -106], [14, -106], [17, -101], [0, -99]]) : oval(0, -103, 21, 4.4), a); cel(curve([[-11, -104], [-9, -114], [2, -117], [11, -112], [12, -104], [0, -101.6]]), a, { hi: 0.2, paint: () => line([[-14, -106], [0, -103.6], [14, -106]], GOLD, 2.4) }); cel(curve([[8, -107], [17, -117], [27, -122, 1], [25, -111], [14, -104]]), LINEN, { line: 1.1, paint: () => line([[9, -107], [25, -120]], dark(LINEN, 0.3), 0.9) }); }
  else if (kind === 'goggles') { line(side ? [[-14, -97], [0, -101], [16, -97]] : [[-16, -97], [0, -100], [16, -97]], ink(LEATHER), 4.6); line(side ? [[-14, -97], [0, -101], [16, -97]] : [[-16, -97], [0, -100], [16, -97]], LEATHER, 3); if (view !== BACK) for (const x of side ? [-11] : [-5.6, 5.6]) { cel(oval(x, -100, side ? 3 : 4.8, 4.6), GOLD, { line: 1.1 }); fill(oval(x, -100, side ? 1.8 : 3.2, 3), '#7fd6ea'); fill(oval(x - 1, -101.2, 1), '#ffffff'); } }
  else if (kind === 'captain') { cel(side ? curve([[-13, -102], [-15, -111], [0, -115], [16, -111], [14, -101], [0, -103]]) : curve(both([[0, -115], [-13, -113], [-18, -108], [-14, -101.6], [-4, -101]])), '#fbf8f0', { paint: () => fill(box(-22, -105.4, 44, 8), a) }); if (view !== BACK) { cel(side ? curve([[-10, -102], [-20, -98.6], [-8, -98]]) : curve([[-11, -101], [0, -102], [11, -101], [8, -97], [-8, -97]]), COAL, { line: 1 }); fill(oval(side ? -12 : 0, -107, 2.6), GOLD); } }
  else if (kind === 'straw') { const straw = '#edcb74'; cel(oval(0, -101, 27, 7), straw, { hi: 0.3, paint: () => { for (let i = -3; i < 4; i++) line([[i * 4, -103], [i * 9, -95]], dark(straw, 0.3), 0.8, 0.6); } }); cel(curve([[-12, -102, 1], [-10, -112], [0, -115], [10, -112], [12, -102, 1], [0, -99]]), straw, { hi: 0.3, paint: () => line([[-14, -104], [0, -100.6], [14, -104]], '#d8574a', 3.6) }); }
  else if (kind === 'veil') { const v = side ? curve([[-10, -104, 1], [0, -112], [12, -108], [19, -94], [20, -74], [21, -56, 1], [7, -56, 1], [6, -78], [3, -92]]) : view === BACK ? curve(both([[0, -112], [-14, -106], [-19, -90], [-20, -58, 1], [-8, -55]])) : curve([[-15, -60, 1], [-21, -62], [-19.6, -90], [-14, -106], [0, -112], [14, -106], [19.6, -90], [21, -62], [15, -60, 1], [15, -88], [10, -99], [0, -102], [-10, -99], [-15, -88]]); cel(v, a, { hi: 0.12 }); if (view !== BACK) { const m = side ? [[-11, -103], [0, -98], [4, -90]] : [[-15.6, -88], [-10.4, -99], [0, -102.4], [10.4, -99], [15.6, -88]]; line(m, ink(LINEN), 4.6); line(m, LINEN, 3.2); } }
  else if (kind === 'helm') { const m = STEEL; cel(side ? curve([[-14, -96, 1], [-10, -108], [2, -113], [14, -106], [18, -92], [14, -78, 1], [7, -80], [6, -94, 1]]) : view === BACK ? curve(both([[0, -113], [-14, -107], [-18, -92], [-15, -78], [-6, -75]])) : curve([[-16, -80, 1], [-18.6, -92], [-14, -106], [0, -113], [14, -106], [18.6, -92], [16, -80, 1], [12.6, -82, 1], [13, -95, 1], [1.8, -97, 1], [1.4, -88, 1], [-1.4, -88, 1], [-1.8, -97, 1], [-13, -95, 1], [-12.6, -82, 1]]), m, { hi: 0.6, deep: 0.42 }); cel(side ? curve([[-4, -112], [6, -122], [20, -116], [22, -104, 1], [13, -108], [4, -112]]) : curve([[-2.4, -111], [-3, -121], [0, -124], [3, -121], [2.4, -111]]), wear.helm, { hi: 0.2 }); }
}

const MENS_BEARD = [[0, -79.4, 1], [-3.6, -80.2], [-6.4, -77.6], [-10, -76.6], [-13, -79], [-14.6, -83, 1], [-15.2, -79], [-12.6, -71.4], [-6, -65.4], [0, -64]];   // its sideburns end thin, under the ears

function paintFace(p, { side, f, eyes, iris, skin, skinDark, hair, beard, scales }) {
  const { fill, line, cel, c } = p, lash = '#3a2230', lip = f ? mix(skin, '#c23a4e', 0.62) : mix(skin, '#4a2024', 0.6), brow = dark(hair, 0.35);
  const eye = (x, k, w) => {
    if (f || eyes === 'shut' || eyes === 'pain') return drawEye(x, k, w);
    c.save(); c.translate(x, -85.2); c.scale(0.88, 0.8); c.translate(-x, 85.6); drawEye(x, k, w); c.restore();
  };
  const drawEye = (x, k, w) => {
    const y = -85.6;
    if (eyes === 'shut') { line([[x - 3.2 * w, y - 0.4], [x, y + 1.4], [x + 3.2 * w, y - 0.4]], lash, 1.5); return; }
    if (eyes === 'pain') { line([[x - 3 * k * w, y - 2.4], [x + 2.4 * k * w, y], [x - 3 * k * w, y + 2.4]], lash, 1.5); return; }
    fill(oval(x, y, 3.5 * w, 3.3), '#fffaf4');
    fill(oval(x - (side ? 0.8 : 0) + k * -0.1, y + 0.1, 2.45 * w, 3.25), dark(iris, 0.3));
    fill(oval(x - (side ? 0.8 : 0), y + 1, 1.9 * w, 2), light(iris, 0.2));
    fill(oval(x - (side ? 0.8 : 0), y - 0.2, 1.1 * w, 1.7), '#24121e');
    fill(oval(x - 1 * w - (side ? 0.4 : 0), y - 1.3, 0.95, 1.1), '#ffffff');
    line([[x - 3.7 * w, y - 1.4 + (k > 0 ? 0.7 : 0)], [x, y - 3.6], [x + 3.7 * w, y - 1.4 + (k < 0 ? 0.7 : 0)]], lash, f ? 1.9 : 1.6);
    if (f) line([[x + k * 3.4 * w, y - 1.8], [x + k * 5 * w, y - 3.4]], lash, 1.3);
    line([[x - 2 * w, y + 3.5], [x + 2 * w, y + 3.5]], skinDark, 0.8);
  };
  if (scales) for (const [x, y] of side ? [[-4, -80], [-1, -82], [-3, -84]] : [[-11, -80], [-9, -78], [-12, -83], [11, -80], [9, -78], [12, -83]]) fill(oval(x, y, 1.3, 1), mix(skin, scales, 0.65));
  if (side) {
    eye(-9.6, 1, 0.72);
    line(f ? [[-13, -91.4], [-9.6, -92.8], [-6, -91.6]] : [[-13.6, -89.8], [-9.6, -90.8], [-5.4, -90.2]], brow, f ? 1.2 : 2.4);
    fill(oval(-7.4, -80.2, 2.4, 1.3), '#ff7a6a', f ? 0.26 : 0.1);
    line([[-13.6, -78.2], [-10.6, -77.6]], lip, 1.5);
    if (beard) cel(curve(f ? [[-14.6, -80, 1], [-10, -79.4], [-4, -82], [2, -88], [4, -80], [-2, -71], [-10, -66], [-14, -71]] : [[-15.4, -80.2, 1], [-10, -79.8], [-5, -77.4], [-1.6, -79], [0.2, -82.4, 1], [3.6, -80.4, 1], [3, -75], [-3, -69.6], [-10.6, -64.6], [-15.4, -69]]), hair, { hi: 0.16, paint: () => line([[-14, -77.4], [-10.4, -77]], mix(lip, '#5a2030', 0.4), 1.5) });
    return;
  }
  for (const k of [-1, 1]) {
    eye(k * 6.3, k, 1);
    line(f ? [[k * 3.2, -91.6], [k * 6.6, -93], [k * 10, -91.2]] : [[k * 2.6, -89.8], [k * 7, -90.8], [k * 10.8, -89.9]], brow, f ? 1.2 : 2.5);
    fill(oval(k * 9.4, -80, 2.7, 1.4), '#ff7a6a', f ? 0.26 : 0.1);
  }
  line([[0.4, -82.6], [-0.7, -80.8], [0.6, -80.4]], skinDark, 1.1);
  if (beard) cel(curve(both(f ? [[0, -79.6, 1], [-4, -80.4], [-9, -79], [-14.4, -86, 1], [-13.6, -76], [-8, -68], [-2, -65]] : MENS_BEARD)), hair, { hi: 0.16, paint: () => line([[-2.6, -76.6], [0, -76], [2.6, -76.6]], '#7a2e34', 1.6) });
  else { line(f ? [[-2.7, -76.6], [0, -75.8], [2.7, -76.6]] : [[-3.4, -76], [0, -75.6], [3.4, -76]], lip, 1.4); if (f) line([[-1.4, -74.9], [1.4, -74.9]], lip, 1, 0.6); }
}

/* ---------------------------------------------------------------- 3. Portraits */

export const MOODS = ['neutral', 'happy', 'love', 'sad', 'angry', 'shy'];
// How open the eyes are, how the brows sit (inner end, outer end), where the eyes look, how red the cheeks get.
const FEELINGS = {
  neutral: { open: 1, brow: [0, 0], look: [0, 0], blush: 0.16 },
  happy: { open: 0.86, brow: [-0.6, -0.3], look: [0, 0], blush: 0.34 },
  love: { open: 0.66, brow: [-0.9, 0.2], look: [0, 0.2], blush: 0.6 },
  sad: { open: 0.78, brow: [-1.9, 1], look: [0, 0.7], blush: 0.12 },
  angry: { open: 0.82, brow: [2.1, -0.9], look: [0, 0], blush: 0.24 },
  shy: { open: 0.74, brow: [-1.2, 0.3], look: [1, 0.6], blush: 0.62 },
};

function paintFineFace(p, { f, mood, iris, skin, skinDark, hair, beard, scales }) {
  const { fill, line, cel, inside, c } = p, feel = FEELINGS[mood] ?? FEELINGS.neutral, lash = '#38202c';
  const lip = f ? mix(skin, '#c22f48', 0.56) : mix(skin, '#9a4440', 0.42), glow = (x, y, rx, ry, colour, alpha) => {
    c.save(); c.translate(x, y); c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, colour); g.addColorStop(1, colour + '00');
    c.globalAlpha = alpha; c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
  };
  // Shade under the fringe and along the jaw, light on the brow, nose and cheeks
  inside(curve(both(FACE[f ? 1 : 0])), () => {
    glow(0, -101, 19, 13, mix(skin, '#8a3050', 0.5), 0.75);
    for (const k of [-1, 1]) { glow(k * 15.5, -80, 6, 12, mix(skin, '#a04050', 0.5), 0.6); glow(k * 6.4, -87.6, 5.6, 4.6, mix(skin, '#a04a58', 0.5), 0.4); glow(k * 8.8, -80.6, 5.4, 3, '#ff5a5a', feel.blush * (f ? 1 : 0.4)); }
    glow(-1, -73.4, 6, 2.6, mix(skin, '#a04050', 0.4), 0.35);
    glow(0, -84, 1.3, 5, light(skin, 0.8), 0.6);
    if (f && (mood === 'shy' || mood === 'love')) for (const k of [-1, 1]) for (let i = -1; i < 2; i++) line([[k * 9 + i * 1.5 + 0.4, -81.6], [k * 9 + i * 1.5 - 0.4, -79.8]], '#e0485a', 0.8, 0.55);
    if (scales) for (const k of [-1, 1]) for (const [x, y] of [[11.6, -83], [12.6, -80.6], [10.6, -80], [11.8, -78], [9.4, -77.8], [13.4, -85.4]]) { fill(oval(k * x, y, 1.05, 0.85), mix(skin, scales, 0.6)); line(oval(k * x, y, 1.05, 0.85), dark(scales), 0.5, 0.7); }
  });

  if (!f) {   // cheekbones, the shadow of a shaved beard, a chin
    inside(curve(both(FACE[0])), () => {
      const stubble = mix(skin, dark(hair, 0.4), 0.7), random = seeded(5);
      for (const k of [-1, 1]) { glow(k * 11, -75.4, 5.4, 6.4, stubble, 0.42); glow(k * 5, -71.6, 6.4, 3.8, stubble, 0.4); glow(k * 2.4, -78.4, 3.6, 1.5, stubble, 0.4); line([[k * 14, -83], [k * 11.4, -80], [k * 9.6, -76.6]], skinDark, 1.2, 0.4); }
      for (let i = 0; i < 260; i++) { const x = random() * 28 - 14, y = -80 + random() * 11; if (Math.abs(x) > 4.6 + (y + 80) * -0.1 || y > -73.4 || y < -77.6) if (y > -79.4 + (Math.abs(x) < 6 ? 0 : (11 - Math.abs(x)) * 0.55)) fill(oval(x, y, 0.17, 0.24), dark(hair, 0.45), 0.42); }
    });
    line([[-1.6, -71.8], [0, -72.3], [1.6, -71.8]], skinDark, 0.9, 0.8);
  }
  for (const k of [-1, 1]) {
    c.save();
    c.translate(k * 6.3, f ? -85.4 : -85);
    c.scale(f ? k : k * 0.9, f ? 1 : 0.8);            // from here +x is towards the ear
    const o = feel.open, up = -2.7 * o - 0.2;
    const almond = curve([[-3.3, 0.9, 1], [-1.6, up * 0.8], [1, up], [3.4, up * 0.55], [4, -0.3, 1], [2.4, 1.9], [-0.6, 2.2]]);
    fill(almond, '#fffaf5');
    inside(almond, () => {
      const x = feel.look[0] * k * 1.1 + 0.25, y = feel.look[1] * 0.7 - 0.35, g = c.createLinearGradient(0, y - 2.8, 0, y + 2.8);
      g.addColorStop(0, dark(iris, 0.62)); g.addColorStop(0.5, iris); g.addColorStop(1, light(iris, 0.5));
      c.fillStyle = g; c.fill(oval(x, y, 2.55, 2.85));
      line(oval(x, y, 2.55, 2.85), dark(iris, 0.65), 0.9);
      for (let i = 0; i < 9; i++) { const t = 0.3 + i / 8 * 2.5; line([[x + Math.cos(t) * 1.3, y + Math.sin(t) * 1.4], [x + Math.cos(t) * 2.2, y + Math.sin(t) * 2.4]], light(iris, 0.65), 0.5, 0.7); }
      fill(oval(x, y, 1.12, 1.35), '#1d0f1a');
      fill(oval(x - 0.95 * k, y - 1.05, 0.85, 0.95), '#ffffff');
      fill(oval(x + 1 * k, y + 1.2, 0.45), '#ffffff', 0.85);
      if (mood === 'love') fill(oval(x + 1.2 * k, y - 0.7, 0.4), '#ffffff', 0.9);
      fill(curve([[-5, -4, 1], [5, -4, 1], [5, up * 0.55 + 0.8], [0, up + 1.3], [-5, 0.6]]), '#5a2a48', 0.28);
    });
    // Upper lid, thick at the outer end
    fill(curve([[-3.7, 1.2, 1], [-1.8, up * 0.86 - 0.2], [1, up - (f ? 0.6 : 0.45)], [3.6, up * 0.6 - (f ? 0.6 : 0.3)], [f ? 5.7 : 4.6, up * 0.35 - (f ? 1.3 : 0.2), 1], [4.1, 0, 1], [3, up * 0.5 + 0.2], [1, up + 0.3], [-1.6, up * 0.78 + 0.4]]), lash);
    if (f) { fill(poly([[2.6, up * 0.7], [4.7, up * 0.8 - 1.5], [3.8, up * 0.5]]), lash); fill(poly([[1.2, up], [2.6, up - 1.5], [2.4, up * 0.85]]), lash); }
    line([[-2, 1.9], [0.6, 2.5], [3.2, 1.6]], mix(skin, lash, 0.7), 0.9, 0.8);
    line([[-2.8, up - 0.7], [0.6, up - 1.9], [3.8, up * 0.7 - 1.7]], skinDark, 1, 0.9);
    const [inner, outer] = feel.brow, wide = 0.62, base = f ? -6.5 : -5.6;
    fill(curve(!f ? [[-4.4, base + 0.5 + inner, 1], [0.6, base - 0.5 + inner * 0.4], [4.4, base - 0.3 + outer], [6.4, base + 1.4 + outer, 1], [0.8, base + 2.1 + inner * 0.4], [-4.2, base + 3.1 + inner, 1]] : [[-3.6, base + 0.9 + inner], [0.4, base - 0.9 + inner * 0.4], [5.4, base + 0.7 + outer, 1], [0.6, base - 0.9 + inner * 0.4 + wide * 1.5], [-3.4, base + 0.9 + inner + wide * 1.7]]), dark(hair, f ? 0.3 : 0.5));
    if (mood === 'sad') { fill(oval(1.6, 3, 0.8, 1.2), '#aee4ff', 0.9); fill(oval(1.35, 2.7, 0.25), '#ffffff'); }
    c.restore();
  }

  line(f ? [[1.5, -88], [1.1, -84], [1.9, -81.4]] : [[1.9, -88.6], [1.5, -84.4], [2.7, -81.2], [1.7, -80]], skinDark, f ? 0.8 : 1.2, f ? 0.55 : 0.85);
  fill(curve([[-1.5, -80.1], [0, -79.6], [1.6, -80.1], [0.2, -79.2]]), mix(skin, '#8a3040', 0.55));
  fill(oval(-0.3, -82, 0.8, 0.6), '#ffffff', 0.4);

  if (beard) cel(curve(both(f ? [[0, -78.8, 1], [-4.4, -79.2], [-9.4, -78], [-14.5, -88, 1], [-13.8, -76], [-8.6, -68], [-2.4, -64.4]] : MENS_BEARD)), hair, { hi: 0.16, paint: () => { for (let i = -7; i <= 7; i++) line([[i * 1.7, -78], [i * 1.5, -72], [i * 0.9, -65]], i % 2 ? dark(hair, 0.35) : light(hair, 0.3), 0.8, 0.6); } });
  const m = f ? -75.6 : -75.8, w = f ? 3.1 : 4;
  const lips = (corner, low, open) => {
    if (open) { fill(curve([[-w - 0.4, m + corner, 1], [0, m + 0.2], [w + 0.4, m + corner, 1], [1.8, m + low + 0.6], [-1.8, m + low + 0.6]]), '#7c2438'); fill(curve([[-w + 0.5, m + corner + 0.35], [0, m + 0.55], [w - 0.5, m + corner + 0.35], [0, m + 1.3]]), '#ffffff'); }
    fill(curve([[-w, m + corner, 1], [-1.1, m - 0.95], [0, m - 0.55], [1.1, m - 0.95], [w, m + corner, 1], [0, m + 0.25]]), dark(lip, 0.14), f ? 1 : 0.22);
    fill(curve([[-w + 0.4, m + corner + (open ? low * 0.5 : 0.05)], [0, m + (open ? low : 0.2)], [w - 0.4, m + corner + (open ? low * 0.5 : 0.05)], [1.5, m + low + 1.1], [-1.5, m + low + 1.1]]), lip, f ? 1 : 0);
    if (!f) line([[-1.9, m + low + 1.5], [0, m + low + 1.8], [1.9, m + low + 1.5]], skinDark, 1.1, 0.75);
    if (!open) line([[-w - 0.2, m + corner], [-1, m + 0.2], [1, m + 0.2], [w + 0.2, m + corner]], '#6b2232', 1);
    if (f) line([[-0.9, m + low + 0.35], [0.5, m + low + 0.4]], '#ffffff', 0.9, 0.55);
  };
  if (mood === 'happy') lips(-0.95, 1.7, true);
  else if (mood === 'love') lips(-0.7, 0.8, false);
  else if (mood === 'sad') lips(0.95, 0.5, false);
  else if (mood === 'angry') lips(0.6, 0.6, false);
  else if (mood === 'shy') lips(0.1, 0.45, false);
  else lips(-0.3, 0.6, false);
}

/** A bust that fills the canvas, transparent behind. `mood` is one of MOODS. */
export function paintPortrait(canvas, look, mood = 'neutral', female = !!look.female) {
  const c = canvas.getContext('2d'), size = Math.min(canvas.width, canvas.height), extras = look.extras ?? [];
  const hat = dressed(look, look.colour ?? LINEN, look.colour2 ?? LINEN, female).hat;
  const tall = ['rabbit-ears', 'antlers', 'witch-hat', 'halo', 'horns'].some(e => extras.includes(e)) ? 84 : hat || look.hairStyle === 'bun' || extras.includes('hood') ? female ? 73 : 76 : female ? 67 : look.hairStyle === 'ponytail' ? 74 : 71;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  const k = size / tall;
  c.translate(canvas.width / 2, canvas.height);
  c.scale(k, k);
  c.translate(0, 50);
  c.rotate({ love: -0.05, shy: 0.06, sad: 0.04, happy: -0.03 }[mood] ?? 0);
  paintPerson(c, look, { mood, female });
  if (mood === 'love') {
    const p = pen(c, 0.5);
    for (const [x, y, r] of [[23, -103, 3.2], [27, -94, 2], [-25, -98, 2.4]]) p.cel(heart(x, y, r), '#ff6f91', { hi: 0.5, dx: -0.5, dy: -0.5 });
  }
  c.restore();
}
const heart = (x, y, r) => curve([[x, y - r * 0.4, 1], [x + r * 0.55, y - r * 0.95], [x + r * 1.1, y - r * 0.3], [x, y + r, 1], [x - r * 1.1, y - r * 0.3], [x - r * 0.55, y - r * 0.95]]);

/* ---- Weapons, lying along +x from the grip ---- */

/** `draw` is the frame of a bow shot, or -1. */
export function paintWeapon(c, { kind, colour, colour2 }, draw = -1) {
  const { cel, line, fill } = pen(c), m = colour ?? STEEL, g = colour2 ?? GOLD;
  const stick = (from, to, colour, wide = 3) => { line([[from, 0], [to, 0]], ink(colour), wide + 2); line([[from, 0], [to, 0]], colour, wide); line([[from, -wide * 0.22], [to, -wide * 0.22]], light(colour, 0.4), wide * 0.3); };
  const blade = (from, to, w, tip = w * 2) => { cel(poly([[from, -w], [to - tip, -w * 0.86], [to, 0], [to - tip, w * 0.86], [from, w]]), m, { dx: 0, dy: -w * 0.9, deep: 0.36, line: 1.2 }); line([[from + 2, -w * 0.3], [to - tip, -w * 0.3]], '#ffffff', w * 0.32, 0.8); };
  if (kind === 'sword') { stick(-6, 3, LEATHER, 3); blade(5, 42, 2.9); cel(box(2.6, -6.4, 3.4, 12.8, 1.6), g, { line: 1.1 }); cel(oval(-7, 0, 2.6), g, { line: 1 }); }
  else if (kind === 'dagger') { stick(-5, 2, LEATHER, 2.8); blade(4, 24, 2.5, 7); cel(box(2, -4.6, 2.8, 9.2, 1.3), g, { line: 1 }); }
  else if (kind === 'greatsword') { stick(-13, 4, DARKLEATHER, 3.4); blade(6, 60, 4.7, 10); cel(curve([[3, -10, 1], [8, -8], [8, 8], [3, 10, 1], [5, 0]]), g, { line: 1.2 }); cel(oval(-14.6, 0, 3.4), g, { line: 1.1 }); fill(oval(7, 0, 2), '#e8506a'); }
  else if (kind === 'spear') { stick(-34, 38, WOOD, 3); cel(poly([[36, 0], [40, -5], [58, 0], [40, 5]]), m, { dx: 0, dy: -2, line: 1.2 }); cel(box(33, -3, 4, 6, 1), g, { line: 1 }); cel(curve([[34, 2], [28, 9, 1], [32, 3]]), '#e8506a', { line: 1 }); }
  else if (kind === 'axe') { stick(-9, 36, WOOD, 3.2); cel(curve([[24, -2, 1], [22, -10], [19, -15, 1], [33, -18], [41, -13, 1], [35, -8], [34, -2, 1]]), m, { hi: 0.5 }); cel(poly([[26, 2], [32, 2], [29, 8]]), m, { line: 1.1 }); }
  else if (kind === 'mace') { stick(-8, 24, WOOD, 3.2); for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283; cel(poly([[30 + Math.cos(t - 0.3) * 6, Math.sin(t - 0.3) * 6], [30 + Math.cos(t) * 11, Math.sin(t) * 11], [30 + Math.cos(t + 0.3) * 6, Math.sin(t + 0.3) * 6]]), g, { line: 1 }); } cel(oval(30, 0, 7), m, { hi: 0.5 }); }
  else if (kind === 'staff') { stick(-28, 34, WOOD, 3.2); cel(curve([[32, -3, 1], [38, -10], [48, -8], [46, -3, 1], [40, -4], [39, 0], [40, 4], [46, 3, 1], [48, 8], [38, 10], [32, 3, 1]]), g, { line: 1.2 }); cel(oval(45, 0, 4.6), m, { hi: 0.7 }); fill(oval(43.6, -1.6, 1.4), '#ffffff'); }
  else if (kind === 'bow') {
    const pull = draw === 1 ? -20 : draw === 0 ? -10 : 2;
    line([[-8, -25], [pull, 0], [-8, 25]], '#fdf6e4', 1.1);
    const limbs = [[-8, -26], [3, -20], [6, -8], [2, 0], [6, 8], [3, 20], [-8, 26]];
    line(limbs, ink(WOOD), 5.4); line(limbs, m === STEEL ? WOOD : m, 3.4); line([[3, -5], [2, 0], [3, 5]], g, 4);
    if (draw === 0 || draw === 1) { line([[pull, 0], [16, 0]], ink(WOOD), 2.4); line([[pull, 0], [16, 0]], '#e6c48c', 1.3); fill(poly([[15, -3], [22, 0], [15, 3]]), STEEL); }
  } else if (kind === 'knuckle') { cel(box(-3, -5, 9, 10, 2.4), m, { hi: 0.4 }); for (const y of [-3.6, 0, 3.6]) cel(poly([[5, y - 1.6], [11, y], [5, y + 1.6]]), g, { line: 0.9 }); }
  else if (kind === 'katar') { cel(box(-3, -5, 6, 10, 1.6), DARKLEATHER, { line: 1.1 }); cel(poly([[3, -6], [18, -4], [30, 0], [18, 4], [3, 6]]), m, { dx: 0, dy: -4, line: 1.2 }); line([[4, 0], [26, 0]], g, 1.4); }
  else if (kind === 'instrument') { stick(4, 30, DARKLEATHER, 3.2); cel(oval(-6, 0, 12, 9.4), m === STEEL ? '#d08a45' : m, { hi: 0.3 }); fill(oval(-2, 0, 3.2), DARKLEATHER); for (const y of [-1.6, 0, 1.6]) line([[-14, y], [30, y * 0.6]], '#fdf6e4', 0.6); cel(box(28, -4, 6, 8, 1.6), g, { line: 1 }); }
  else if (kind === 'hoe') { stick(-16, 40, WOOD, 3); cel(poly([[37, -2], [43, -2], [43, 13], [35, 15]]), m, { hi: 0.4 }); }
  else if (kind === 'ladle') { stick(-6, 18, WOOD, 2.6); cel(oval(21, 1, 5.4, 4.4), STEEL, { hi: 0.4 }); }
  else if (kind === 'rod') { stick(-10, 14, DARKLEATHER, 3); line([[14, 0], [46, -3], [66, -9]], ink(WOOD), 3); line([[14, 0], [46, -3], [66, -9]], '#e0b070', 1.5); }
  else if (kind === 'book') { cel(poly([[-2, -10], [15, -10], [15, 10], [-2, 10]]), m === STEEL ? '#8a4fa8' : m, { hi: 0.2 }); fill(box(-1, 7.4, 15, 2.2), LINEN); cel(oval(7, -1, 3.6), g, { line: 1 }); line([[1.4, -10], [1.4, 10]], g, 1.2); }
}

export function paintShield(c, { colour = STEEL, colour2 = GOLD } = {}) {
  const { cel, line } = pen(c);
  cel(curve([[-15, -17, 1], [0, -20], [15, -17, 1], [15, 0], [9, 13], [0, 20, 1], [-9, 13], [-15, 0]]), colour2, { line: 1.6 });
  cel(curve([[-11.6, -13.6, 1], [0, -16], [11.6, -13.6, 1], [11.4, 0], [7, 10], [0, 15.4, 1], [-7, 10], [-11.4, 0]]), colour, { hi: 0.35, paint: () => { line([[0, -18], [0, 16]], colour2, 2.6); line([[-13, -4], [13, -4]], colour2, 2.6); } });
}

/* ---------------------------------------------------------------- 4. Monsters */

/**
 * Every body looks to the lower left; the page mirrors it for the right, and `m.back` turns it away.
 * m: a, b (sine and cosine of the step), open (mouth, 0-1), back, shut (eyes), feral.
 */
const BODIES = {
  blob(p, x, y, m) {
    const w = m.a * 2;
    p.cel(curve([[-27 - w, -3], [-28 - w * 0.5, -17], [-17, -36 + w], [0, -43 + w * 1.6], [17, -36 + w], [28 + w * 0.5, -17], [27 + w, -3], [12, 1], [-12, 1]]), x, { hi: 0.45, dx: -4, dy: -4 });
    p.fill(curve([[-16, -30], [-9, -36], [-4, -35], [-12, -26]]), '#ffffff', 0.8);
    p.fill(oval(12, -9, 3, 2), light(x, 0.5), 0.7); p.fill(oval(17, -15, 1.7), light(x, 0.5), 0.7); p.fill(oval(-20, -8, 2), light(x, 0.5), 0.6);
    if (y !== '#ffffff') p.line([[-22, -5], [0, -1.6], [22, -5]], y, 2.4, 0.5);
    face(p, m, -6, -19, 8.4, 4.2, { smile: 1 });
  },
  mushroom(p, x, y, m) {
    for (const k of [-1, 1]) p.cel(oval(k * 8 - 2, -3 - Math.max(0, m.a * k) * 4, 6, 4), dark(y, 0.14));
    p.cel(curve([[-13, -25, 1], [13, -25, 1], [15, -8], [9, -2], [-10, -2], [-15, -8]]), y, { hi: 0.4 });
    face(p, m, -4, -14, 6.4, 3.4, { smile: 1 });
    p.cel(oval(0, -26, 24, 7), dark(y, 0.12));
    for (let i = -4; i <= 4; i++) p.line([[i * 2.4, -27], [i * 5, -21]], dark(y, 0.4), 0.9, 0.6);
    p.cel(curve([[-31, -26], [-26, -44 + m.a], [-10, -56 + m.a], [8, -57 + m.a], [25, -45 + m.a], [31, -26], [16, -29], [0, -30], [-16, -29]]), x, { hi: 0.28, dx: -4, dy: -3, paint: () => { for (const [a, b, r] of [[-13, -42, 5.6], [6, -48, 6.4], [20, -36, 4.8], [-24, -32, 3.6], [3, -34, 3.2]]) { p.fill(oval(a, b, r, r * 0.8), dark(y, 0.14)); p.fill(oval(a - 0.7, b - 0.7, r * 0.86, r * 0.66), y); } } });
  },
  rabbit(p, x, y, m) {
    const hop = Math.abs(m.a) * 3;
    p.cel(oval(m.back ? 0 : 18, -15 - hop, 7), light(x, 0.6), { hi: 0.4 });
    for (const k of [1, -1]) p.cel(oval(k * 7 + 5, -4 - (k > 0 ? hop : 0), 9, 4.4), k > 0 ? dark(x, 0.12) : x);
    p.cel(curve([[-13, -7], [-12, -23 - hop], [2, -28 - hop], [16, -21 - hop], [18, -8], [3, -1]]), x, { hi: 0.35 });
    for (const k of [1, -1]) { const tip = k * 7 + m.a * 2; p.cel(curve([[-8 + k * 5, -41 - hop], [-10 + k * 7, -58], [-5 + tip + k * 3, -71 - hop], [0 + tip + k * 2, -58], [-3 + k * 5, -41 - hop]]), k > 0 ? dark(x, 0.1) : x); if (!m.back) p.fill(curve([[-7 + k * 5, -44 - hop], [-7 + k * 7, -58], [-4 + tip + k * 3, -66 - hop], [-2 + tip + k * 2, -57], [-4 + k * 5, -44 - hop]]), y); }
    p.cel(oval(-7, -32 - hop, 15.6, 13.4), x, { hi: 0.4 });
    if (!m.back) { p.fill(oval(-10, -26 - hop, 7, 5), light(x, 0.7)); face(p, m, -9, -33 - hop, 6.8, 3.7, { nose: y, cheeks: 1 }); p.fill(box(-11.8, -25 - hop, 3.4, 3.4 + m.open * 2, 0.6), '#ffffff'); p.cel(oval(-8, -5, 4.6, 3.4), light(x, 0.4)); }
  },
  bird(p, x, y, m) {
    const flap = m.b * 13, lift = -16 - m.a * 2;
    p.c.save(); p.c.translate(0, lift);
    wing(p, 6, -26, 1, flap, dark(x, 0.16), y);
    p.cel(curve([[8, -18], [24, -13], [32, -5, 1], [22, -4], [28, 2, 1], [14, -4], [6, -8]]), dark(x, 0.12));
    p.cel(curve([[-16, -24], [-10, -37], [4, -37], [15, -24], [13, -8], [0, -1], [-12, -7]]), x, { hi: 0.25 });
    if (!m.back) p.fill(curve([[-13, -20], [-6, -24], [3, -18], [2, -7], [-5, -2.6], [-11, -8]]), y === '#f0e4cc' || y === '#ffffff' ? y : light(x, 0.6));
    for (const k of [-1, 1]) { p.line([[k * 4 - 1, -2], [k * 4 - 2, 5]], '#d98a34', 2.6); p.line([[k * 4 - 6, 6.6], [k * 4 - 2, 5], [k * 4 + 1, 7]], '#d98a34', 2); }
    p.cel(oval(-7, -40, 13, 11.6), x, { hi: 0.3 });
    p.cel(poly([[-4, -50], [2, -60], [4, -49]]), y); p.cel(poly([[-12, -49], [-12, -58], [-5, -51]]), y);
    if (!m.back) { p.fill(oval(-13, -40, 5.4, 5.8), light(x, 0.6)); p.fill(oval(-2, -40, 5.6, 6), light(x, 0.6)); face(p, m, -8, -41, 5.4, 3.6, {}); p.cel(curve([[-12.6, -37, 1], [-8, -39], [-5, -36, 1], [-9, -29 - m.open * 2, 1]]), '#f0a437', { hi: 0.4 }); if (m.open) p.cel(poly([[-11, -31], [-6, -32], [-8, -26]]), '#d9762c', { line: 1 }); }
    wing(p, 5, -27, -1, flap, x, y);
    p.c.restore();
  },
  bee(p, x, y, m) {
    const lift = -20 - m.a * 3;
    p.c.save(); p.c.translate(0, lift);
    for (const [k, a] of [[1, -0.5], [-1, -1.1]]) { p.c.save(); p.c.translate(4, -22); p.c.rotate(a + m.b * 0.35); p.fill(oval(17, 0, 17, 8.4), '#eefaff', 0.8); p.line(oval(17, 0, 17, 8.4), '#7f9cb4', 1.3); p.line([[2, 0], [30, k]], '#9fb8cc', 1); p.c.restore(); }
    p.cel(poly([[26, -8], [38, -3], [27, -2]]), '#4a3a3c');
    p.cel(oval(9, -10, 20, 14), x, { hi: 0.4, paint: () => { for (const a of [6, 17, 27]) p.line([[a, -26], [a + 4, -10], [a, 6]], y, 5.6); } });
    for (const k of [-6, 1, 8]) p.line([[k, 1], [k - 3, 8]], '#3a2c34', 2.2);
    p.cel(oval(-13, -15, 13, 12.4), x, { hi: 0.4 });
    for (const k of [-1, 1]) { p.line([[-15 + k * 4, -26], [-18 + k * 6, -35], [-23 + k * 7, -38]], '#3a2c34', 1.8); p.fill(oval(-23 + k * 7, -38, 2.4), '#3a2c34'); }
    p.fill(curve([[-24, -5], [-13, -8], [-2, -4], [-3, -9], [-13, -11], [-24, -9]]), light(x, 0.65));
    face(p, m, -15, -16, 6, 3.7, { smile: 1, cheeks: 1 });
    p.c.restore();
  },
  beetle(p, x, y, m) {
    feet(p, m, [-16, -2, 14], y, 12);
    p.cel(oval(-18, -14, 12, 11), y, { hi: 0.25 });
    p.cel(curve([[-22, -21], [-32, -32], [-31, -44, 1], [-25, -36], [-19, -38, 1], [-17, -23]]), y, { hi: 0.4 });
    p.cel(curve([[-15, -7], [-15, -26], [0, -38], [20, -34], [30, -18], [26, -5], [4, -1]]), x, { hi: 0.45, dx: -4, dy: -4 });
    p.line([[-14, -30], [6, -22], [29, -16]], dark(x, 0.55), 1.6);
    p.line([[-10, -8], [8, -4], [25, -6]], dark(x, 0.45), 1.4, 0.7);
    for (const [a, b] of [[2, -31], [14, -28], [6, -14], [18, -12]]) p.fill(oval(a, b, 2.2, 1.5), light(x, 0.6), 0.6);
    if (!m.back) { face(p, m, -22, -15, 4.6, 3.3, {}); for (const k of [-1, 1]) p.cel(curve([[-26 + k * 4, -7], [-31 + k * 6 - m.open * 2 * k, -2], [-26 + k * 1.6, 2, 1], [-24 + k * 3, -5]]), LINEN, { line: 1.1 }); }
  },
  spider(p, x, y, m) {
    for (const back of [true, false]) for (let i = 0; i < 4; i++) for (const k of back ? [1] : [-1]) {
      const at = -14 + i * 9, step = Math.sin(m.t * 6.283 + i * 1.9 + k) * m.go * 3, spread = (i - 1.5) * 11;
      const leg = [[at * 0.5 + 2, -16], [at * 0.6 + spread * 0.7 + k * -9 - 2, -32 - k * 3], [at + spread + k * -11 - 4, (back ? -7 : 2) - Math.max(0, step)]];
      p.line(leg, ink(x), 5.6); p.line(leg, back ? dark(x, 0.25) : x, 3.4); p.line([leg[1], leg[2]], y, 1.4, 0.7);
    }
    p.cel(oval(15, -25 + m.a, 19, 17), x, { hi: 0.25, dx: -4, dy: -4, paint: () => { p.fill(curve([[9, -38], [15, -31], [22, -38], [19, -27], [24, -18], [15, -23], [7, -17], [11, -27]]), y); } });
    p.cel(oval(-10, -17 + m.a, 13.6, 11.6), x, { hi: 0.3 });
    if (!m.back) { for (const [a, b, r] of [[-19, -21, 2], [-14, -25, 1.7], [-7, -25, 1.7], [-3, -21, 1.7]]) p.fill(oval(a, b + m.a, r), m.feral ? '#ff5a4a' : '#ffffff'); face(p, m, -12, -16 + m.a, 4.4, 3, {}); for (const k of [-1, 1]) p.cel(poly([[-12 + k * 4 - 1.6, -9], [-12 + k * 4 + 1.6, -9], [-12 + k * (2 + m.open * 2), -1]]), LINEN, { line: 1 }); }
  },
  wolf(p, x, y, m) { hound(p, x, y, m, { snout: 13, ear: 12, bushy: 1, ruff: 1 }); },
  cat(p, x, y, m) { hound(p, x, y, m, { snout: 6, ear: 10, bushy: 0, marks: 1 }); },
  boar(p, x, y, m) {
    p.line([[25, -28], [33, -32 + m.a * 2], [31, -38]], ink(x), 4); p.line([[25, -28], [33, -32 + m.a * 2], [31, -38]], x, 2.2);
    hooves(p, m, [-9, 17], dark(x, 0.1), 12);
    p.cel(curve([[-22, -14], [-18, -35], [2, -46], [21, -39], [29, -24], [23, -10], [0, -6]]), x, { hi: 0.18, dx: -3.5, dy: -4 });
    const spikes = []; for (let i = 0; i < 9; i++) { const t = i / 8, bx = -20 + t * 46, by = -37 - Math.sin(t * 3.1) * 11; spikes.push([bx - 1, by + 5, 1], [bx + 5, by - 9 + (i % 2) * 3, 1]); } spikes.push([28, -28, 1], [6, -33], [-18, -27, 1]);
    p.cel(curve(spikes), y, { hi: 0.25 });
    const hy = m.a * 1.2;
    p.cel(curve([[-15, -33 + hy], [-27, -33 + hy], [-36, -20 + hy], [-35, -9 + hy], [-23, -5 + hy], [-10, -11 + hy], [-7, -25 + hy]]), light(x, 0.06), { hi: 0.2 });
    for (const [a, b] of [[-14, -33], [-25, -35]]) p.cel(curve([[a - 4, b + 3 + hy], [a + 1, b - 10 + hy, 1], [a + 6, b + 3 + hy]]), dark(x, 0.12));
    if (m.back) return;
    p.cel(oval(-34, -14 + hy, 6.4, 5.6), mix(x, '#f0a0a0', 0.6)); p.fill(oval(-36, -14 + hy, 1.1, 1.8), '#4a2030'); p.fill(oval(-32, -14 + hy, 1.1, 1.8), '#4a2030');
    for (const [a, k] of [[-28, 1], [-38, 0.7]]) p.cel(curve([[a, -8 + hy, 1], [a - 4 * k, -12 + hy], [a - 5 * k, -22 + hy, 1], [a + 3 * k, -13 + hy], [a + 4 * k, -7 + hy, 1]]), LINEN, { hi: 0.4, line: 1.2 });
    face(p, m, -24, -23 + hy, 5.4, 3, {});
  },
  bear(p, x, y, m) {
    hooves(p, m, [-13, 18], dark(x, 0.1), 16);
    p.cel(curve([[-24, -14], [-23, -40], [-4, -56], [20, -50], [32, -28], [27, -9], [0, -4]]), x, { hi: 0.16, dx: -4, dy: -4, paint: () => { for (let i = 0; i < 16; i++) { const a = -18 + (i * 17) % 46, b = -46 + (i * 11) % 38; p.line([[a, b], [a - 2, b + 5]], dark(x, 0.35), 1.3, 0.5); } } });
    const hy = m.a * 1.4;
    for (const a of [-30, -8]) { p.cel(oval(a, -56 + hy, 6.4), x); p.fill(oval(a, -55.4 + hy, 3.4), y); }
    p.cel(curve([[-37, -42 + hy], [-29, -58 + hy], [-10, -58 + hy], [-2, -42 + hy], [-6, -27 + hy], [-20, -21 + hy], [-34, -28 + hy]]), x, { hi: 0.2 });
    if (m.back) return;
    p.cel(oval(-22, -33 + hy, 10, 8), light(y, 0.45)); p.fill(oval(-23, -37 + hy, 4.4, 3), '#3a2430');
    if (m.open) { p.fill(oval(-22, -28 + hy, 5.4, 2 + m.open * 3), '#7c2438'); for (const k of [-1, 1]) p.fill(poly([[-22 + k * 4 - 1.2, -30 + hy], [-22 + k * 4 + 1.2, -30 + hy], [-22 + k * 4, -25.5 + hy]]), '#ffffff'); } else p.line([[-27, -29 + hy], [-22, -27.6 + hy], [-17, -29 + hy]], '#3a2430', 1.5);
    face(p, m, -21, -44 + hy, 8, 3.2, {});
    for (const a of [-19, -14, -9]) p.fill(poly([[a - 1.4, -2], [a + 1.4, -2], [a - 0.6, 3]]), LINEN);
  },
  snake(p, x, y, m) {
    const w = m.a * 2, body = (pts, wide) => { p.line(pts, ink(x), wide + 3); p.line(pts, dark(x, 0.25), wide); p.line(pts.map(([a, b]) => [a - 1, b - 1.6]), x, wide * 0.7); };
    p.cel(curve([[20, -8], [32, -10 - w], [40, -18 - w, 1], [36, -4], [22, 0]]), x);
    body([[24, -6], [4, -3], [-14, -6], [-10, -13], [8, -13], [22, -14]], 12);
    body([[20, -16], [2, -20], [-10, -18], [-6, -26], [6, -34 + w], [6, -46], [-6, -54 + w]], 12);
    p.line([[4, -24], [9, -36], [6, -47], [-2, -53]], y, 4.4, 0.95);
    for (let i = 0; i < 5; i++) p.fill(poly([[-14 + i * 8, -7], [-10 + i * 8, -10], [-6 + i * 8, -7], [-10 + i * 8, -4]]), y, 0.85);
    p.cel(curve([[4, -60 + w], [-8, -66 + w], [-22, -61 + w], [-29, -52 + w], [-22, -45 + w], [-6, -45 + w], [5, -51 + w]]), x, { hi: 0.25 });
    if (m.back) return;
    if (m.open) { p.fill(curve([[-28, -51 + w], [-14, -49 + w], [-6, -47 + w], [-16, -39 + w], [-26, -43 + w]]), '#a82c48'); for (const a of [-24, -17]) p.fill(poly([[a - 1.4, -50 + w], [a + 1.4, -50 + w], [a - 0.4, -42 + w]]), '#ffffff'); }
    else { p.line([[-28, -50 + w], [-37, -48 + w], [-42, -51 + w]], '#e0405a', 1.6); p.line([[-37, -48 + w], [-41, -45 + w]], '#e0405a', 1.6); }
    face(p, m, -15, -57 + w, 6, 3.4, { slit: 1 });
  },
  frog(p, x, y, m) {
    const pump = m.a * 1.6;
    for (const k of [1, -1]) p.cel(curve([[k * 13 + 4, -18], [k * 27 + 4, -22], [k * 33 + 3, -10], [k * 28 + 2, 1], [k * 13, 1], [k * 18, -7]]), k > 0 ? dark(x, 0.14) : x);
    p.cel(curve([[-26, -10], [-24, -27], [0, -35 + pump], [24, -27], [26, -10], [14, 0], [-14, 0]]), x, { hi: 0.25, dx: -3, dy: -3, paint: () => { if (!m.back) p.fill(curve([[-24, -12], [-8, -15], [12, -13], [18, 2], [-18, 4]]), y); for (const [a, b, r] of [[12, -27, 3.4], [19, -19, 2.6], [3, -31, 2.4]]) p.fill(oval(a, b, r), dark(x, 0.3)); } });
    for (const k of [-1, 1]) p.cel(oval(-4 + k * 12, -35 + pump, 8, 8), x, { hi: 0.25 });
    if (!m.back) { face(p, m, -5, -36 + pump, 11.6, 4.4, {}); p.line([[-24, -18], [-14, -13 + m.open * 2], [2, -13 + m.open * 2], [15, -18]], ink(x), 1.8); if (m.open) p.fill(curve([[-19, -15.6], [-5, -13], [10, -15.6], [-4, -6]]), '#c23a50'); }
    for (const k of [-1, 1]) for (const a of [-3, 0, 3]) p.cel(oval(k * 11 + a - 3, 0, 2.2, 1.8), y, { line: 0.9 });
  },
  crab(p, x, y, m) {
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { const step = Math.sin(m.t * 6.283 + i * 2 + k) * m.go * 3, leg = [[k * 15, -12], [k * (26 + i * 3), -18 + i * 5], [k * (29 + i * 2), 1 - Math.max(0, step)]]; p.line(leg, ink(x), 5); p.line(leg, dark(x, 0.1), 3); }
    for (const k of [-1, 1]) {
      const up = k < 0 ? m.open * 9 : m.open * 3, cx = k * 29 - 2, cy = -29 - up;
      p.line([[k * 17, -15], [k * 27, -20 - up * 0.5]], ink(x), 7.4); p.line([[k * 17, -15], [k * 27, -20 - up * 0.5]], x, 5);
      p.cel(curve([[cx - 7, cy + 7], [cx - 10, cy - 4], [cx - 4, cy - 15, 1], [cx - 1, cy - 5, 1], [cx + 6, cy - 14, 1], [cx + 10, cy - 3], [cx + 6, cy + 7]]), x, { hi: 0.35 });
    }
    p.cel(curve([[-23, -12], [-20, -24], [0, -29 + m.a], [20, -24], [23, -12], [12, -3], [-12, -3]]), x, { hi: 0.35, dx: -3, dy: -3, paint: () => { p.fill(curve([[-22, -10], [0, -7], [22, -10], [16, 2], [-16, 2]]), y); for (const [a, b] of [[8, -22], [14, -17], [3, -24]]) p.fill(oval(a, b, 1.9), light(x, 0.5), 0.8); } });
    if (!m.back) { for (const k of [-1, 1]) p.line([[-2 + k * 6, -24], [-2 + k * 7, -31]], ink(x), 3.4); face(p, m, -2, -33, 7, 4, {}); p.line([[-7, -13], [-2, -11.4], [3, -13]], ink(x), 1.5); }
  },
  fish(p, x, y, m) {
    p.c.save(); p.c.translate(0, -13 - Math.abs(m.a) * 3);
    p.cel(curve([[17, -13], [31, -27 + m.a * 3], [36, -25 + m.a * 3, 1], [29, -11], [36, 3 + m.a * 3, 1], [28, 3], [17, -8]]), y, { paint: () => { for (let i = -2; i < 3; i++) p.line([[18, -11], [38, -11 + i * 8]], dark(y, 0.35), 1, 0.6); } });
    p.cel(curve([[-8, -24], [1, -38], [14, -33, 1], [12, -20]]), y);
    p.cel(curve([[-29, -12], [-20, -25], [-2, -28], [13, -21], [21, -11], [10, -1], [-8, 3], [-24, -2]]), x, { hi: 0.35, dx: -3, dy: -4, paint: () => { p.fill(curve([[-30, -6], [-10, -4], [20, -8], [10, 8], [-24, 8]]), light(y, 0.5)); for (let i = 0; i < 9; i++) p.line(curve([[-4 + (i % 3) * 7, -20 + Math.floor(i / 3) * 6], [-1 + (i % 3) * 7, -17 + Math.floor(i / 3) * 6], [-4 + (i % 3) * 7, -14 + Math.floor(i / 3) * 6]], true), dark(x, 0.35), 1.1, 0.6); } });
    p.cel(curve([[-6, -6], [4, -8], [8, 6 + m.b * 3], [-2, 5 + m.b * 3]]), y);
    if (!m.back) { face(p, m, -18, -14, 5, 4, {}); p.line([[-29, -8], [-24, -5 + m.open * 2]], ink(x), 1.6); }
    p.c.restore();
    for (const k of [-1, 1]) p.cel(oval(k * 6 - 2, -3 - Math.max(0, m.a * k) * 4, 5.6, 3), y);
  },
  bat(p, x, y, m) {
    p.c.save(); p.c.translate(0, -26 - m.a * 4);
    for (const k of [-1, 1]) { p.c.save(); p.c.translate(k * 8, -13); p.c.scale(k, 1); p.c.rotate(-0.15 - m.b * 0.5); p.cel(curve([[0, 0, 1], [13, -17, 1], [34, -16, 1], [31, -4], [37, 7, 1], [26, 4], [22, 14, 1], [13, 7], [5, 12, 1]]), dark(x, 0.08), { paint: () => { p.fill(curve([[4, 2], [14, -10], [30, -11], [26, 0], [16, 6]]), y, 0.55); for (const t of [[34, -16], [37, 7], [22, 14]]) p.line([[13, -17], t], ink(x), 1.5); } }); p.c.restore(); }
    p.cel(oval(0, -10, 14, 14.4), x, { hi: 0.22 });
    for (const k of [-1, 1]) { p.cel(curve([[k * 4 - 1, -20], [k * 9 - 1, -38, 1], [k * 14 - 1, -16]]), x); if (!m.back) p.fill(curve([[k * 6 - 1, -22], [k * 9 - 1, -33, 1], [k * 12 - 1, -18]]), y); }
    if (!m.back) { p.fill(oval(-2, -4, 8, 6), light(x, 0.3)); face(p, m, -2, -13, 6, 3.8, {}); p.fill(oval(-2, -6, 5, 1 + m.open * 3), '#6c1c34'); for (const k of [-1, 1]) p.fill(poly([[-2 + k * 3 - 1.2, -7], [-2 + k * 3 + 1.2, -7], [-2 + k * 3, -2]]), '#ffffff'); }
    p.c.restore();
  },
  plant(p, x, y, m) {
    for (const k of [-1, 1]) { p.cel(curve([[0, -4], [k * 13, -16], [k * 29, -13 + m.a * k * 2, 1], [k * 24, -3], [k * 8, 1]]), k > 0 ? dark(x, 0.12) : x, { paint: () => p.line([[0, -4], [k * 14, -9], [k * 28, -13]], light(x, 0.4), 1.2) }); }
    const w = m.a * 3;
    for (const k of [-1, 1]) { const vine = [[k * 4, -10], [k * 17, -22], [k * 25 + w, -36], [k * 19 + w, -44 - m.open * 5]]; p.line(vine, ink(x), 5.6); p.line(vine, x, 3.4); p.cel(curve([[k * 19 + w, -42], [k * 13 + w, -52, 1], [k * 24 + w, -50]]), x, { line: 1.1 }); }
    p.line([[0, -2], [-3 + w * 0.4, -18], [w, -30]], ink(x), 11); p.line([[0, -2], [-3 + w * 0.4, -18], [w, -30]], x, 8);
    p.c.save(); p.c.translate(w, -39);
    for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283 + 0.2; p.c.save(); p.c.rotate(t); p.cel(curve([[8, -7], [22, -8], [28, 0, 1], [22, 8], [8, 7]]), i % 2 ? dark(y, 0.1) : y, { hi: 0.25 }); p.c.restore(); }
    p.cel(oval(-1, 0, 15, 13.6), m.back ? x : light(x, 0.35), { hi: 0.35 });
    if (!m.back) { face(p, m, -3, -4, 6, 3.4, {}); if (m.feral || m.open) { p.fill(curve([[-12, 3], [-3, 1], [7, 3], [-3, 6 + m.open * 6]]), '#8c2040'); for (let i = 0; i < 4; i++) p.fill(poly([[-10 + i * 4.4, 2], [-6.6 + i * 4.4, 2], [-8.4 + i * 4.4, 5.6]]), '#ffffff'); } else p.line([[-7, 3], [-3, 5], [1, 3]], ink(x), 1.4); }
    p.c.restore();
  },
  tree(p, x, y, m) {
    for (const k of [-1, 1]) { const leg = [[k * 7, -14], [k * 12, -6 - Math.max(0, m.a * k) * 4], [k * 15, 0 - Math.max(0, m.a * k) * 5]]; p.line(leg, ink(x), 11); p.line(leg, dark(x, 0.12), 8); }
    p.cel(curve([[-15, -6], [-13, -30], [-17, -48], [17, -48], [13, -30], [16, -6], [5, -1], [-6, -1]]), x, { hi: 0.18, dx: -3, paint: () => { for (const a of [-9, 1, 9]) p.line([[a, -48], [a + 2, -30], [a - 1, -4]], dark(x, 0.42), 1.5, 0.6); } });
    for (const k of [-1, 1]) { const up = k < 0 ? m.open * 14 : 0, arm = [[k * 12, -32], [k * 25, -28 - up], [k * 31, -38 - up * 1.4 + m.a * k * 2]]; p.line(arm, ink(x), 8); p.line(arm, x, 5.4); for (const q of [-5, 0, 5]) p.line([arm[2], [arm[2][0] + q + k * 2, arm[2][1] - 8]], ink(x), 2.4); }
    const sway = m.a * 1.5;
    leafy(p, y, [[-17 + sway, -55, 13], [17 + sway, -55, 13], [0 + sway, -52, 14], [-9 + sway, -66, 13], [10 + sway, -67, 13], [0 + sway, -75, 10]]);
    if (!m.back) { p.fill(curve([[-9, -20], [-2, -22 - m.open], [6, -20], [-1, -13 + m.open * 5]]), '#2f1a24'); face(p, m, -2, -31, 7, 3.8, {}); }
  },
  skeleton(p, x, y, m) {
    const bone = (pts, w = 4) => { p.line(pts, ink(x), w + 2.4); p.line(pts, x, w); };
    for (const k of [1, -1]) { const lift = Math.max(0, m.a * k) * 6; bone([[k * 5, -28], [k * 7 - lift * 0.4, -15 - lift * 0.5], [k * 7, -3 - lift]]); p.cel(oval(k * 7 - 3, -2 - lift, 6, 3), x, { line: 1.2 }); }
    p.cel(curve([[-9, -32], [0, -29], [9, -32], [7, -23], [-7, -23]]), y);
    bone([[0, -30], [0, -46]], 4.4);
    p.cel(curve([[-13, -58], [0, -61], [13, -58], [12, -44], [0, -39], [-12, -44]]), dark(x, 0.62), { line: 1.2 });
    for (let i = 0; i < 4; i++) { p.line([[-12, -56 + i * 4.6], [0, -53 + i * 4.6], [12, -56 + i * 4.6]], ink(x), 4); p.line([[-12, -56 + i * 4.6], [0, -53 + i * 4.6], [12, -56 + i * 4.6]], x, 2.4); }
    bone([[14, -56], [20, -45], [16, -34 - m.a * 2]], 3.6);
    if (!m.back) p.cel(oval(19, -39 - m.a * 2, 8, 9), y, { hi: 0.3 });
    const swing = m.open * 24, hx = -21 - swing * 0.3, hy = -40 - swing;
    bone([[-14, -56], [-21, -47 - swing * 0.4], [hx, hy]], 3.6);
    p.c.save(); p.c.translate(hx, hy); p.c.rotate(4.1 - m.open * 1.1); paintWeapon(p.c, { kind: 'sword', colour: '#a9a4a0', colour2: y }); p.c.restore();
    p.cel(curve([[-15, -72], [-10, -86], [6, -88], [14, -76], [10, -65], [5, -61], [-9, -61]]), x, { hi: 0.4 });
    if (m.back) return;
    for (const a of [-8, 2]) { p.fill(oval(a, -73, 4.2, 4.6), '#2d1a2c'); if (!m.shut) { p.fill(oval(a - 0.4, -72.6, 1.9), m.feral ? '#ff5038' : '#7fe0ff'); p.fill(oval(a - 0.8, -73, 0.7), '#ffffff'); } }
    p.fill(poly([[-4.6, -68], [-3, -71], [-1.4, -68]]), '#2d1a2c');
    p.line([[-9, -63.6 + m.open], [5, -63.6 + m.open]], ink(x), 1.3); for (let i = 0; i < 4; i++) p.line([[-7 + i * 3.6, -65], [-7 + i * 3.6, -61.6 + m.open]], ink(x), 1);
  },
  ghost(p, x, y, m) {
    const w = m.a * 3; p.c.globalAlpha = 0.92;
    p.cel(curve([[-19, -40], [-15, -62], [0, -70], [15, -62], [20, -40], [21, -22], [17 + w, -7, 1], [10, -14], [4 - w, -3, 1], [-3, -13], [-11 + w, -5, 1], [-15, -15], [-23, -9 + w, 1], [-22, -24]]), x, { hi: 0.4, dx: -4, dy: -4, paint: () => { for (const a of [-10, 3, 12]) p.line([[a, -30], [a + w * 0.5, -10]], dark(x, 0.35), 1.3, 0.5); } });
    for (const k of [-1, 1]) p.cel(curve([[k * 16, -44], [k * 26, -42 - m.open * 10], [k * 31, -34 - m.open * 14, 1], [k * 25, -30 - m.open * 4], [k * 17, -32]]), x, { hi: 0.3 });
    p.cel(curve([[-15, -52], [-17, -64], [0, -76], [17, -64], [15, -52], [9, -62], [0, -66], [-9, -62]]), y, { hi: 0.2 });
    if (!m.back) { if (m.feral) p.fill(oval(-3, -52, 11, 10), '#241832', 0.75); face(p, m, -3, -53, 5.4, 3.8, { glow: 1 }); p.fill(oval(-3, -44, 3, 1.6 + m.open * 3.4), '#2a1838'); }
  },
  golem(p, x, y, m) {
    const slab = (pts, k = 0) => p.cel(poly(pts), k ? dark(x, k) : x, { hi: 0.3, dx: -3, dy: -3 });
    for (const k of [1, -1]) { const up = Math.max(0, m.a * k) * 4; slab([[k * 9 - 9, -17 - up], [k * 9 + 8, -17 - up], [k * 9 + 10, -1 - up], [k * 9 - 11, -1 - up]], k > 0 ? 0.14 : 0.05); }
    slab([[23, -48], [35, -43], [37, -26], [31, -14 - m.a * 2], [21, -20], [20, -36]], 0.14);
    slab([[-23, -20], [-27, -41], [-17, -55], [8, -58], [26, -48], [27, -27], [18, -13], [-14, -12]]);
    p.line([[-14, -50], [-6, -40], [-12, -28], [-2, -19]], y, 2.2); p.line([[-6, -40], [6, -36], [14, -42]], y, 2.2); p.line([[6, -36], [9, -24]], y, 2);
    slab([[-17, -56], [-13, -73], [4, -76], [14, -66], [11, -53], [-9, -51]]);
    const up = m.open * 26;
    slab([[-24, -45], [-37, -42 - up * 0.5], [-41, -24 - up], [-32, -13 - up], [-23, -20 - up * 0.6], [-20, -36]], 0.04);
    p.fill(curve([[-15, -56], [2, -60], [10, -54], [-6, -49]]), '#8fb35a', 0.55);
    if (!m.back) { p.fill(poly([[-13, -66], [6, -67], [7, -60], [-12, -59]]), dark(x, 0.6)); if (!m.shut) for (const a of [-8, 2]) { p.fill(oval(a, -63, 3), m.feral ? '#ff5038' : y); p.fill(oval(a - 0.6, -63.6, 1.1), '#ffffff'); } }
  },
  elemental(p, x, y, m) {
    const w = m.a * 3; p.c.save(); p.c.translate(0, -10 - m.b * 2);
    p.fill(oval(0, -28, 30, 32), light(x, 0.3), 0.22);
    p.cel(curve([[0, -2, 1], [-13, -9], [-21, -25], [-16, -42], [-10, -50 + w], [-13, -62, 1], [-2, -56], [3, -72 + w, 1], [10, -54], [17, -58, 1], [18, -41], [22, -26], [13, -9]]), x, { hi: 0.4, dx: -4, dy: -3 });
    p.cel(curve([[0, -8], [-10, -16], [-12, -29], [-3, -42 + w], [6, -36], [11, -26], [8, -13]]), y, { line: 0, hi: 0.5 });
    for (let i = 0; i < 4; i++) { const t = m.t * 6.283 + i * 1.571; p.cel(poly([[Math.cos(t) * 30, -30 + Math.sin(t) * 11 - 6], [Math.cos(t) * 30 + 4, -30 + Math.sin(t) * 11], [Math.cos(t) * 30, -30 + Math.sin(t) * 11 + 6], [Math.cos(t) * 30 - 4, -30 + Math.sin(t) * 11]]), light(x, 0.4), { line: 1.1 }); }
    face(p, m, -4, -27, 6, 3.8, { smile: 1 });
    p.c.restore();
  },
  dragon(p, x, y, m) {
    const flap = m.b * 6;
    leather(p, 9, -40, 1, flap, dark(x, 0.12), y);
    p.cel(curve([[14, -20], [31, -14], [43, -20 + m.a * 3], [49, -31 + m.a * 3, 1], [48, -12 + m.a * 2], [35, -2], [14, -5]]), x, { hi: 0.2 });
    hooves(p, m, [-10, 14], dark(x, 0.08), 14);
    p.cel(curve([[-19, -14], [-19, -33], [-3, -46], [15, -40], [25, -22], [17, -7], [-6, -4]]), x, { hi: 0.22, dx: -3.6, dy: -4, paint: () => { if (!m.back) { p.fill(curve([[-21, -31], [-9, -36], [-1, -20], [-5, -4], [-20, -8]]), light(y, 0.35)); for (let i = 0; i < 5; i++) p.line([[-20, -28 + i * 5], [-4, -27 + i * 5]], dark(y, 0.3), 1.1, 0.6); } } });
    for (let i = 0; i < 4; i++) p.cel(poly([[1 + i * 7, -44 + i * 4], [7 + i * 7, -53 + i * 5], [9 + i * 7, -40 + i * 5]]), y, { line: 1.2 });
    p.line([[-10, -36], [-15, -49], [-17, -55]], ink(x), 16); p.line([[-10, -36], [-15, -49], [-17, -55]], x, 13.4);
    const hy = m.a * 1.4 - m.open * 3;
    for (const k of [0, 9]) p.cel(curve([[-15 + k, -70 + hy], [-8 + k, -80 + hy], [2 + k, -84 + hy, 1], [-2 + k, -73 + hy], [-8 + k, -65 + hy]]), LINEN, { hi: 0.4 });
    p.cel(curve([[-5, -62 + hy], [-12, -73 + hy], [-26, -72 + hy], [-41, -61 + hy], [-43, -54 + hy], [-28, -50 + hy], [-9, -51 + hy]]), x, { hi: 0.25 });
    if (!m.back) {
      p.cel(curve([[-39, -53 + hy], [-26, -50 + hy], [-11, -52 + hy], [-15, -43 + hy + m.open * 4], [-33, -44 + hy + m.open * 6]]), dark(x, 0.1)); if (m.open) p.fill(curve([[-37, -52 + hy], [-24, -50 + hy], [-15, -51 + hy], [-22, -44 + hy + m.open * 3]]), '#d8344c');
      for (const a of [-37, -31, -25]) p.fill(poly([[a - 1.5, -53 + hy], [a + 1.5, -52.6 + hy], [a, -48 + hy]]), '#ffffff'); p.fill(oval(-39, -60 + hy, 1.4, 1), ink(x));
      face(p, m, -21, -62 + hy, 5, 3.6, { slit: 1 });
    }
    leather(p, 6, -39, -1, flap, x, y);
  },
  scorpion(p, x, y, m) {
    const w = m.a * 2, s = m.open * 12;
    const tail = [[18, -12], [32, -20], [36, -36 + w], [26, -49 + w - s * 0.3], [10 - s, -50 + w]];
    p.line(tail, ink(x), 12); p.line(tail, x, 9); for (const [a, b] of [[30, -18], [36, -30], [32, -43], [20, -50]]) p.fill(oval(a, b + w, 2.4), y);
    p.cel(curve([[12 - s, -56 + w], [2 - s, -56 + w], [-9 - s, -45 + w, 1], [1 - s, -46 + w], [10 - s, -43 + w]]), y, { hi: 0.4 });
    feet(p, m, [-12, 0, 12, 20], y, 14);
    p.cel(curve([[-20, -8], [-16, -20], [2, -24], [20, -18], [25, -9], [12, -3], [-10, -2]]), x, { hi: 0.35, paint: () => { for (const a of [-2, 7, 16]) p.line([[a, -26], [a + 3, -12], [a, 0]], dark(x, 0.45), 1.5); } });
    for (const k of [1, -1]) { const cx = -29 + (k > 0 ? 7 : -2) - m.open * 3, cy = -15 + (k > 0 ? -9 : 3); p.line([[-14, -11], [cx + 7, cy + 2]], ink(x), 7); p.line([[-14, -11], [cx + 7, cy + 2]], x, 4.6); p.cel(curve([[cx + 8, cy + 5], [cx + 5, cy - 7], [cx - 11, cy - 8, 1], [cx - 4, cy - 1, 1], [cx - 12, cy + 4, 1], [cx - 1, cy + 8]]), k > 0 ? dark(x, 0.12) : x, { hi: 0.3 }); }
    if (!m.back) face(p, m, -13, -15, 4.4, 3, {});
  },
  yeti(p, x, y, m) {
    const shag = (pts, k = 0) => p.cel(curve(pts), k ? dark(x, k) : x, { hi: 0.3, dx: -3.5, dy: -4 });
    for (const k of [1, -1]) { const up = Math.max(0, m.a * k) * 5; p.cel(oval(k * 11 - 3, -4 - up, 11, 5.6), y); shag([[k * 10 - 9, -20 - up], [k * 10 + 9, -20 - up], [k * 10 + 10, -5 - up, 1], [k * 10 + 3, -8 - up, 1], [k * 10 - 3, -4 - up, 1], [k * 10 - 10, -7 - up, 1]], k > 0 ? 0.1 : 0.04); }
    shag([[22, -56], [34, -44], [37, -24 - m.a * 2], [33, -14, 1], [27, -18, 1], [22, -13, 1], [19, -34]], 0.1); p.cel(oval(30, -14 - m.a * 2, 6, 5), y);
    shag([[-26, -20, 1], [-27, -46], [-16, -66], [6, -70], [23, -58], [29, -38], [28, -17, 1], [20, -20, 1], [12, -12, 1], [2, -18, 1], [-8, -11, 1], [-16, -18, 1]]);
    const up = m.open * 28;
    shag([[-23, -56], [-35, -44 - up * 0.7], [-38, -24 - up], [-34, -13 - up, 1], [-28, -17 - up, 1], [-21, -13 - up * 0.8, 1], [-18, -36]], 0.03); p.cel(oval(-31, -13 - up, 6.4, 5.4), y);
    if (m.back) return;
    p.cel(curve([[-20, -52], [-14, -61], [3, -61], [9, -52], [5, -40], [-6, -36], [-17, -41]]), y, { hi: 0.25 });
    face(p, m, -6, -52, 6, 3.4, {}); p.fill(curve([[-13, -44.6], [-6, -46], [2, -44.6], [-6, -41 + m.open * 4]]), '#38203a'); for (const a of [-10, -1]) p.fill(poly([[a - 1.4, -41.6], [a + 1.4, -41.6], [a, -47]]), '#ffffff');
    for (const k of [-1, 1]) p.cel(curve([[-5 + k * 12, -66], [-5 + k * 21, -71], [-5 + k * 22, -80, 1], [-5 + k * 26, -68], [-5 + k * 15, -60]]), LINEN, { hi: 0.3 });
  },
  eye(p, x, y, m) {
    p.c.save(); p.c.translate(0, -16 - m.b * 3);
    for (let i = 0; i < 5; i++) { const a = -14 + i * 7, vein = [[a, -8], [a + m.a * 2, 4], [a + 3 - m.a * 3, 13 - Math.abs(i - 2) * 2]]; p.line(vein, ink(y), 5); p.line(vein, y, 2.8); }
    for (const [a, r] of [[-20, -0.9], [-9, -0.35], [4, 0.1], [16, 0.6]]) { p.c.save(); p.c.translate(a * 0.8, -40 + Math.abs(a) * 0.35); p.c.rotate(r); p.cel(curve([[-3, 4], [-4, -8], [0, -17, 1], [4, -7], [3, 4]]), y); p.c.restore(); }
    p.cel(oval(0, -23, 24, 22), x, { hi: 0.35, dx: -4, dy: -4 });
    if (!m.back) {
      const lid = m.shut ? 1 : m.feral ? 0.66 : 0.9;
      const white = curve([[-22, -22, 1], [-14, -22 - 13 * lid], [2, -22 - 14 * lid], [13, -22, 1], [1, -10], [-13, -10]]);
      p.fill(white, '#fff6ea'); p.inside(white, () => { p.fill(oval(-6, -21, 9.4, 10), y); p.fill(oval(-6, -20, 7, 7.4), light(y, 0.35)); p.fill(oval(-6, -21, m.feral ? 2.2 : 4.4, 7), '#1c0e1c'); p.fill(oval(-9, -25, 2.6), '#ffffff'); for (const [a, b] of [[-19, -18], [8, -26], [9, -17]]) p.line([[a, b], [a * 0.7, b + 1]], '#e06a6a', 1); });
      p.line(white, ink(x), 1.8); p.line([[-23, -24], [-14, -24 - 13 * lid], [2, -24 - 14 * lid], [14, -24]], ink(x), 3);
      if (m.open) { p.fill(curve([[-14, -5], [-4, -7], [7, -5], [-4, 0 + m.open * 2]]), '#4a1030'); for (let i = 0; i < 4; i++) p.fill(poly([[-12 + i * 5, -6], [-8 + i * 5, -6], [-10 + i * 5, -2]]), '#ffffff'); }
    }
    p.c.restore();
  },
  armour(p, x, y, m) {
    for (const k of [1, -1]) { const up = Math.max(0, m.a * k) * 5; p.cel(curve([[k * 8 - 6, -27], [k * 8 + 6, -27], [k * 9 + 6, -6 - up], [k * 9 + 5, -1 - up, 1], [k * 9 - 11, -1 - up, 1], [k * 9 - 6, -9 - up]]), k > 0 ? dark(x, 0.14) : x, { hi: 0.45 }); }
    p.cel(oval(22, -40 - m.a, 8, 17), dark(x, 0.12), { hi: 0.4 });
    p.cel(curve([[-13, -30], [13, -30], [17, -19, 1], [0, -15], [-17, -19, 1]]), y, { hi: 0.3 });
    p.cel(curve([[-17, -61], [0, -65], [18, -61], [16, -42], [9, -29], [-9, -29], [-16, -42]]), x, { hi: 0.5, deep: 0.4, dx: -4, dy: -3, paint: () => { p.line([[0, -66], [-1, -29]], dark(x, 0.5), 1.4); p.line([[-18, -47], [-1, -42], [18, -47]], y, 2); } });
    for (const k of [1, -1]) p.cel(curve([[k * 13, -66], [k * 24, -65], [k * 30, -54, 1], [k * 21, -51], [k * 11, -54]]), k > 0 ? dark(x, 0.12) : x, { hi: 0.55, paint: () => p.line([[k * 10, -54], [k * 21, -53], [k * 32, -56]], y, 2) });
    p.fill(oval(-1, -68, 9, 5), '#1d1228');
    const lift = -2 - m.b * 1.5; p.c.save(); p.c.translate(0, lift);
    p.cel(curve([[-14, -72], [-14, -86], [-2, -95], [11, -88], [13, -73], [4, -67], [-8, -67, 1]]), x, { hi: 0.5, deep: 0.4 });
    p.cel(curve([[-2, -94], [4, -106], [18, -104], [23, -92, 1], [12, -95], [6, -90]]), y);
    if (!m.back) { p.fill(curve([[-13, -82, 1], [-2, -80], [8, -83, 1], [7, -77], [-3, -74], [-12, -77]]), '#1d1228'); if (!m.shut) for (const a of [-8, 1]) { p.fill(oval(a, -79, 2.3), m.feral ? '#ff5038' : '#8fe8ff'); p.fill(oval(a - 0.4, -79.4, 0.8), '#ffffff'); } p.line([[-6, -73], [-6, -69]], dark(x, 0.6), 1.2); p.line([[-2, -72.6], [-2, -68.6]], dark(x, 0.6), 1.2); }
    p.c.restore();
    const s = m.open; p.c.save(); p.c.translate(-24 - s * 4, -38 - s * 16); p.c.rotate(4.3 - s * 1.2); paintWeapon(p.c, { kind: 'greatsword', colour: light(x, 0.3), colour2: y }); p.c.restore();
    p.cel(oval(-24 - s * 4, -40 - s * 14, 7, 9), x, { hi: 0.5 });
  },
  worm(p, x, y, m) {
    const n = 5;
    for (let i = n; i >= 0; i--) { const t = i / n, hump = Math.sin(m.t * 6.283 + i * 1.3) * 2.6 * m.go; const cx = -11 + t * 38, cy = -13 - hump - (i === 0 ? 7 : 0) + t * 5, r = 15 - t * 6.6; p.cel(oval(cx, cy, r, r * 0.94), i % 2 ? dark(x, 0.07) : x, { hi: 0.3, dx: -3, dy: -3 }); if (i) { p.fill(oval(cx - 1, cy - r * 0.3, r * 0.26), y); p.cel(oval(cx - 2, cy + r * 0.86, 2.8, 2.2), y, { line: 1 }); } }
    for (const k of [-1, 1]) { p.line([[-12 + k * 5, -33], [-14 + k * 8, -42 + m.a * 1.5]], ink(x), 2); p.cel(oval(-14 + k * 8, -43 + m.a * 1.5, 2.8), y, { line: 1.1 }); }
    if (m.back) return;
    if (m.feral) { p.fill(oval(-17, -15, 8.4, 6 + m.open * 3), '#7c1c34'); p.line(oval(-17, -15, 8.4, 6 + m.open * 3), ink(x), 1.4); for (let i = 0; i < 9; i++) { const t = i / 9 * 6.283, rx = 8, ry = 5.6 + m.open * 3; p.fill(poly([[-17 + Math.cos(t - 0.25) * rx, -15 + Math.sin(t - 0.25) * ry], [-17 + Math.cos(t + 0.25) * rx, -15 + Math.sin(t + 0.25) * ry], [-17 + Math.cos(t) * rx * 0.45, -15 + Math.sin(t) * ry * 0.45]]), '#ffffff'); } face(p, m, -13, -26, 6, 2.8, {}); }
    else face(p, m, -15, -21, 6.4, 4, { smile: 1, cheeks: 1 });
  },
};
export const BODY_NAMES = Object.keys(BODIES);

/** Two eyes. A feral monster's are red and slanted under a heavy brow: that is how you tell it will come for you. */
function face(p, m, x, y, apart, r, { smile, cheeks, nose, slit, glow }) {
  if (m.back) return;
  for (const k of [-1, 1]) {
    const ex = x + k * apart * (k < 0 ? 0.9 : 1), rr = r * (k < 0 ? 0.92 : 1);
    if (m.shut) { p.line([[ex - rr, y - rr * 0.5], [ex + rr * 0.6 * k, y + rr * 0.2], [ex - rr, y + rr * 0.8]].map(([a, b]) => [k < 0 ? a : 2 * ex - a, b]), '#2a1424', 1.8); continue; }
    if (m.feral) {
      const e = poly([[ex - k * rr * 1.15, y + rr * 0.1], [ex + k * rr * 1.25, y - rr * 0.95], [ex + k * rr * 0.9, y + rr * 0.6], [ex - k * rr * 0.4, y + rr * 0.85]]);
      p.fill(oval(ex, y, rr * 1.9, rr * 1.5), '#ff3a20', 0.2);
      p.fill(e, '#ffd23c'); p.line(e, '#5a1020', 1.3);
      p.fill(oval(ex - 0.4, y + 0.1, rr * 0.4, rr * 0.62), '#d81e1e'); p.fill(oval(ex - 0.4, y + 0.1, rr * 0.18, rr * 0.5), '#2a0810');
      p.line([[ex - k * rr * 1.4, y - rr * 0.35], [ex + k * rr * 1.5, y - rr * 1.45]], '#2a1020', 2.2);
    } else {
      p.fill(oval(ex, y, rr * 0.86, rr * 1.12), glow ? '#ffffff' : '#2b1826');
      if (glow) p.fill(oval(ex, y, rr * 0.5, rr * 0.8), '#4a6ac8');
      else { p.fill(oval(ex - rr * 0.28, y - rr * 0.42, rr * 0.36), '#ffffff'); p.fill(oval(ex + rr * 0.24, y + rr * 0.42, rr * 0.18), '#ffffff', 0.8); }
      if (slit) p.fill(oval(ex + rr * 0.2, y, rr * 0.16, rr * 0.8), '#ffe27a', 0.8);
    }
  }
  if (cheeks && !m.feral) for (const k of [-1, 1]) p.fill(oval(x + k * apart * 1.6, y + r * 1.4, r * 0.7, r * 0.45), '#ff7d8a', 0.45);
  if (nose) p.fill(oval(x - 1, y + r * 1.15, 2, 1.5), nose);
  if (smile) { if (m.open || m.feral) p.fill(curve([[x - r * 1.3, y + r * 1.4, 1], [x - 0.5, y + r * 1.7], [x + r * 1.3, y + r * 1.4, 1], [x - 0.5, y + r * 2.6]]), '#7c2040'); else p.line([[x - r * 0.8, y + r * 1.4], [x - 0.5, y + r * 1.8], [x + r * 0.8, y + r * 1.4]], '#4a2034', 1.6); }
}

/** Short legs in pairs, at the front and the back. */
function hooves(p, m, spots, colour, tall) {
  spots.forEach((x, i) => { for (const k of [1, -1]) { const up = Math.max(0, m.a * k * (i ? -1 : 1)) * 4, a = x + k * 5 + (k > 0 ? 3 : 0); p.cel(curve([[a - 5, -tall], [a + 5, -tall], [a + 4.6, -1 - up, 1], [a - 6.4, -1 - up, 1], [a - 5.4, -5 - up]]), k > 0 ? dark(colour, 0.16) : colour); } });
}
function feet(p, m, spots, colour, reach) {
  spots.forEach((x, i) => { for (const k of [1, -1]) { const step = Math.sin(m.t * 6.283 + i * 2.1 + k) * m.go * 3, leg = [[x, -12], [x + (i - 1) * 4 - 2, k > 0 ? -16 : -8], [x + (i - 1) * reach * 0.4 - 4, k > 0 ? -5 : 2 - Math.max(0, step)]]; p.line(leg, ink(colour), 5); p.line(leg, k > 0 ? dark(colour, 0.2) : colour, 2.8); } });
}
function wing(p, x, y, k, flap, colour, tip) {
  const s = k > 0 ? 0.86 : 1;
  p.cel(curve([[x, y + 4], [x + 5, y - 9 - flap * 0.6], [x + 19 * s, y - 21 - flap], [x + 34 * s, y - 22 - flap * 1.4, 1], [x + 31 * s, y - 9 - flap], [x + 27 * s, y - 3 - flap * 0.7, 1], [x + 20 * s, y + 2 - flap * 0.4], [x + 15 * s, y + 8, 1], [x + 6, y + 11]]), colour, { hi: 0.2, paint: () => { p.line([[x + 12 * s, y + 5], [x + 26 * s, y - 13 - flap]], tip, 3, 0.7); p.line([[x + 19 * s, y + 3], [x + 30 * s, y - 8 - flap]], dark(colour, 0.35), 1.2, 0.6); } });
}
function leather(p, x, y, k, flap, colour, web) {
  const s = k > 0 ? -0.75 : 1, at = (a, b, q) => [x + a * s, y + b - flap * a * 0.03, q];
  p.cel(curve([at(0, 4, 1), at(12, -22, 1), at(38, -30, 1), at(33, -14), at(42, -2, 1), at(29, -4), at(28, 9, 1), at(16, 2), at(8, 12, 1)]), web, { paint: () => { for (const t of [at(38, -30), at(42, -2), at(28, 9)]) p.line([at(12, -22), t], dark(web, 0.45), 1.8); } });
  const bone = [at(0, 4), at(12, -22), at(38, -30)]; p.line(bone, ink(colour), 6); p.line(bone, colour, 3.8);
}
function hound(p, x, y, m, { snout, ear, bushy, ruff, marks }) {
  const w = m.a * 3;
  if (bushy) p.cel(curve([[19, -29], [30, -35 + w], [43, -31 + w, 1], [41, -20 + w], [30, -17], [19, -21]]), x, { hi: 0.2, paint: () => p.fill(oval(43, -28 + w, 8, 9), y) });
  else { const t = [[21, -26], [33, -30], [37, -42 + w], [32, -51 + w]]; p.line(t, ink(x), 7); p.line(t, x, 4.6); p.line(t.slice(2), y, 4.6); }
  for (const [a, far] of [[18, 1], [-8, 1], [12, 0], [-14, 0]]) {
    const step = m.a * (far ? -1 : 1) * (a > 0 ? 1 : -1), px = a - step * 6, up = Math.max(0, step) * 4, c = far ? dark(x, 0.2) : x;
    p.cel(curve([[a - 5, -22], [a + 5, -22], [px + 3.4, -8 - up], [px + 3, 0 - up, 1], [px - 7, 0 - up, 1], [px - 4, -5 - up], [a - 3, -12]]), c, { paint: () => p.fill(box(px - 9, -4 - up, 16, 8), marks ? y : dark(y, far ? 0.2 : 0)) });
  }
  p.cel(curve([[-20, -20], [-18, -33], [0, -37], [19, -34], [25, -24], [19, -14], [2, -15], [-13, -12]]), x, { hi: 0.2, dx: -3, dy: -4, paint: () => { if (marks) for (const a of [-4, 5, 14]) p.line([[a, -40], [a + 3, -28]], y, 3); else p.fill(curve([[-12, -40], [6, -42], [24, -36], [14, -30], [0, -32]]), y, 0.8); } });
  if (ruff) { const r = []; for (let i = 0; i < 9; i++) { const t = i / 8 * 5 + 0.6; r.push([-17 + Math.cos(t) * 13, -31 + Math.sin(t) * 13, 1], [-17 + Math.cos(t + 0.3) * 17, -31 + Math.sin(t + 0.3) * 16, 1]); } p.cel(curve(r), light(x, 0.12), { hi: 0.2 }); }
  const hy = m.a * 1.2 - m.open * 2, hx = -23;
  for (const [a, far] of [[hx + 9, 1], [hx - 2, 0]]) { p.cel(curve([[a - 5, -44 + hy], [a + 3, -47 - ear + hy, 1], [a + 7, -41 + hy]]), far ? dark(x, 0.14) : x); if (!m.back) p.fill(curve([[a - 2, -44 + hy], [a + 2.6, -44 - ear * 0.7 + hy, 1], [a + 4.4, -42 + hy]]), y); }
  p.cel(curve([[hx + 13, -38 + hy], [hx + 7, -48 + hy], [hx - 5, -48 + hy], [hx - 11, -39 + hy], [hx - 9 - snout, -32 + hy], [hx - 7 - snout, -26 + hy], [hx + 1, -24 + hy], [hx + 11, -28 + hy]]), x, { hi: 0.25 });
  if (m.back) return;
  p.fill(curve([[hx - 8, -34 + hy], [hx - 8 - snout, -31 + hy], [hx - 7 - snout, -27 + hy], [hx, -25.6 + hy], [hx + 7, -28 + hy], [hx, -33 + hy]]), marks ? light(x, 0.7) : light(x, 0.4));
  p.fill(oval(hx - 8 - snout, -31.6 + hy, 2.6, 2), '#2f1a24');
  if (m.open) { p.cel(curve([[hx - 6 - snout, -26 + hy], [hx + 3, -25 + hy], [hx + 3, -20 + hy], [hx - 4 - snout, -18 + hy - m.open]]), '#c23048', { line: 1.4 }); }
  if (m.open || m.feral) for (const a of [-snout - 3, -snout + 1, 0]) p.fill(poly([[hx + a - 1.5, -26.6 + hy], [hx + a + 1.5, -26 + hy], [hx + a, -21.6 + hy]]), '#ffffff');
  else p.line([[hx - 6 - snout, -26.6 + hy], [hx - snout * 0.5, -25 + hy], [hx + 2, -26.6 + hy]], '#2f1a24', 1.3);
  face(p, m, hx - 1, -37.6 + hy, 5.4, 3.2, { slit: marks });
}

/**
 * One frame of a monster. Poses: idle (2 frames), walk (4), hit (3), cast, hurt, dead.
 * `back` is for walking away from the viewer. Its scale is left to the caller.
 */
export function paintMonster(c, { body, colour, colour2, extras = [] }, { pose = 'idle', frame = 0, back = false, feral = false } = {}) {
  const p = pen(c), t = pose === 'walk' ? frame / 4 : frame / 2, moving = pose === 'walk' ? 1 : 0, has = e => extras.includes(e);
  const m = { t, go: moving, a: moving ? Math.sin(t * 6.283) : pose === 'idle' && frame ? 0.45 : 0, b: moving ? Math.cos(t * 6.283) : pose === 'idle' ? (frame ? -0.7 : 0.7) : 0.4, open: pose === 'hit' ? [0.35, 1, 0.5][frame] : pose === 'cast' ? 0.7 : 0, back, shut: pose === 'hurt' || pose === 'dead', feral };
  c.save();
  if (pose === 'dead') { c.translate(0, -2); c.scale(1.1, 0.46); c.rotate(0.16); }
  else if (pose === 'hurt') { c.translate(4, 0); c.rotate(0.13); c.scale(1.04, 0.94); }
  else if (pose === 'hit') { c.translate([5, -8, -3][frame], 0); c.rotate([0.09, -0.1, -0.03][frame]); c.scale(...[[0.96, 1.05], [1.07, 0.95], [1, 1]][frame]); }
  else if (pose === 'idle' && frame) c.scale(1.018, 0.982);
  if (has('dragon-wings') && body !== 'dragon') for (const k of [1, -1]) leather(p, 4, -38, k, m.b * 6, colour, colour2);
  if (has('dragon-wings') && body === 'dragon') { c.save(); c.translate(-4, -12); c.scale(1.3, 1.3); leather(p, 8, -20, 1, m.b * 6, colour, colour2); leather(p, 8, -20, -1, m.b * 6, colour, colour2); c.restore(); }
  (BODIES[body] ?? BODIES.blob)(p, colour ?? '#8fd0e8', colour2 ?? '#ffffff', m);
  if (has('leaves')) for (let i = 0; i < 7; i++) { c.save(); c.translate(-6 + i * 5, -51 + Math.abs(i - 2) * 2.4); c.rotate((i - 3) * 0.4); p.cel(curve([[0, 5, 1], [-5, -2], [0, -10, 1], [5, -2]]), i % 2 ? '#7cc05a' : '#5da648', { line: 1.1 }); c.restore(); }
  if (has('horns')) for (const k of [0, 1]) p.cel(curve([[-22 + k * 14, -70], [-26 + k * 19, -84], [-20 + k * 26, -96, 1], [-15 + k * 20, -84], [-13 + k * 13, -68]]), '#e0528a', { hi: 0.4 });
  if (has('crown')) p.cel(poly([[-16, -72], [-19, -84], [-10, -78], [-4, -88], [2, -78], [11, -84], [8, -72]]), GOLD, { hi: 0.5 });
  c.restore();
}

/** Round masses of leaves, lit from the upper left. Also the crown of every tree. */
function leafy(p, colour, balls, seed = 3) {
  const random = seeded(seed), { fill } = p;
  for (const [x, y, r] of balls) fill(oval(x, y, r + 1.6), ink(colour));
  for (const [x, y, r] of balls) fill(oval(x, y, r), dark(colour, 0.42));
  for (const [x, y, r] of balls) { fill(oval(x - r * 0.12, y - r * 0.14, r * 0.86), dark(colour, 0.16)); fill(oval(x - r * 0.24, y - r * 0.28, r * 0.62), colour); }
  for (const [x, y, r] of balls) for (let i = 0; i < r * 1.1; i++) {
    const t = random() * 6.283, d = Math.sqrt(random()) * r * 0.92, a = x + Math.cos(t) * d, b = y + Math.sin(t) * d, up = (Math.cos(t) + Math.sin(t)) * d / r;
    p.c.save(); p.c.translate(a, b); p.c.rotate(random() * 3); fill(oval(0, 0, r * 0.13 + 0.8, r * 0.075 + 0.6), up < -0.2 ? light(colour, 0.35) : up < 0.35 ? light(colour, 0.08) : dark(colour, 0.3), 0.85); p.c.restore();
  }
}

/* ---------------------------------------------------------------- 5. Places */

const GREENS = { town: ['#6fb04a', '#83bd4e', '#5da250'], meadow: ['#7ab84a', '#8cc456', '#62a84e'], woods: ['#4f9448', '#5c9c44', '#3f8650'], ruins: ['#d9a340', '#e0b858', '#c98438'], marsh: ['#7f9a50', '#6f8a54', '#8f9c50'], shore: ['#6cb45a', '#7fbe5c', '#5aa65e'] };

/** A tree for one cell, standing on (0, 0). `variant` is 0-5. About 150 wide and 190 tall. */
export function paintTree(c, theme, variant) {
  const p = pen(c), { cel, line, fill } = p, random = seeded(variant * 97 + theme.length * 13 + 5);
  const trunk = (w, h, colour = '#9a6b42') => cel(curve([[-w, -h, 1], [-w * 0.8, -h * 0.4], [-w * 1.7, 0], [-w * 0.4, -2], [w * 0.3, 1], [w * 1.8, 0], [w * 0.8, -h * 0.4], [w, -h, 1]]), colour, { dx: -3, paint: () => { for (const x of [-0.3, 0.35]) line([[w * x, -h], [w * x * 0.6, -h * 0.5], [w * x, -4]], dark(colour, 0.35), 1.6, 0.6); } });
  const pine = (green, snow) => {
    trunk(7, 26, '#8a5c3c');
    for (let i = 0; i < 4; i++) {
      const y = -18 - i * 31, w = 46 - i * 9.5, pts = [[0, y - 48, 1]];
      for (let k = 0; k <= 6; k++) { const x = w - k / 6 * w * 2; pts.push([x, y + (k % 2 ? 4 : -5) + (1 - Math.abs(x) / w) * 5, 1]); }
      cel(curve(pts), snow ? mix(green, '#dff0fa', 0.3) : green, { hi: 0.16, dx: -5, dy: -4, paint: () => {
        for (let k = 0; k < 16; k++) { const x = (random() - 0.5) * w * 1.6, b = y - random() * 30; line([[x, b], [x + x * 0.12, b + 6]], random() < 0.5 ? light(green, 0.25) : dark(green, 0.3), 1.5, 0.7); }
        if (snow) fill(curve([[0, y - 50, 1], [w * 0.6, y - 12], [w * 0.36, y - 16], [w * 0.1, y - 9], [-w * 0.2, y - 15], [-w * 0.5, y - 8], [-w * 0.66, y - 13]]), '#f8fcff');
      } });
    }
  };
  if (theme === 'snowfield') pine(['#4f9088', '#5a9a8a', '#467f86'][variant % 3], true);
  else if (theme === 'desert' && variant > 2) {
    const green = ['#6fa552', '#7bb05c', '#5f9a5a'][variant % 3], arm = (pts, w) => { line(pts, ink(green), w + 3); line(pts, dark(green, 0.22), w); line(pts.map(([x, y]) => [x - w * 0.14, y]), green, w * 0.62); };
    const h = 88 + variant * 6;
    arm([[4, -34], [27, -38], [29, -66]], 15); arm([[-4, -48], [-25, -52], [-26, -78 - variant * 2]], 14); arm([[0, -7], [0, -h]], 25);
    for (let y = -14; y > -h; y -= 11) for (const x of [-7, 0, 7]) line([[x, y], [x - 2, y - 4]], '#f7f3cf', 1.4);
    for (const [x, y] of [[0, -h - 12], [28, -73]]) for (const k of [-1, 0, 1]) cel(curve([[x, y + 4, 1], [x + k * 7 - 4, y - 5], [x + k * 9, y - 8, 1], [x + k * 7 + 3, y - 3]]), '#ff7fa4', { line: 1 });
  } else if (theme === 'desert' || (theme === 'shore' && variant < 4)) {
    const lean = (variant % 2 ? 1 : -1) * 13, h = 116 + (variant % 3) * 10, bark = '#b98a56', green = GREENS.shore[variant % 3];
    cel(curve([[-8, 0], [-6 + lean * 0.4, -h * 0.5], [-5 + lean, -h], [5 + lean, -h], [7 + lean * 0.4, -h * 0.5], [10, 0]]), bark, { paint: () => { for (let y = -5; y > -h; y -= 9) line([[-14 + lean * -y / h, y], [lean * -y / h, y + 3], [14 + lean * -y / h, y]], dark(bark, 0.35), 1.5, 0.8); } });
    for (const t of [-2.7, -0.45, -2.2, -0.95, 2.75, 0.35]) {
      const len = 56, dx = Math.cos(t), dy = Math.sin(t) * 0.7, x = lean, y = -h - 2, tip = [x + dx * len, y + dy * len + 26], mid = [x + dx * len * 0.55, y + dy * len * 0.7 - 10];
      cel(curve([[x, y - 3, 1], [mid[0], mid[1] - 9], [tip[0], tip[1], 1], [mid[0] - dx * 3, mid[1] + 10], [x, y + 5, 1]]), t < -1 ? green : dark(green, 0.08), { hi: 0.22, paint: () => { line([[x, y], mid, tip], light(green, 0.5), 1.4); for (let i = 1; i < 7; i++) { const u = i / 7, a = x + (tip[0] - x) * u, b = y + (tip[1] - y) * u * u - 12 * Math.sin(u * 3.1); line([[a, b - 2], [a + dx * 5, b + 15]], dark(green, 0.4), 1.2, 0.6); } } });
    }
    for (const [x, y] of [[-6, 2], [5, 4], [0, 8]]) cel(oval(lean + x, -h + y, 5), '#9c6236', { hi: 0.3, line: 1.2 });
  } else if (theme === 'marsh') {
    trunk(11, 72, '#76604e');
    for (const k of [-1, 1]) { const b = [[k * 5, -62], [k * 24, -82], [k * 40, -86]]; line(b, ink('#76604e'), 10); line(b, '#76604e', 7); }
    const green = GREENS.marsh[variant % 3];
    leafy(p, green, [[-34, -92, 20], [33, -94, 20], [-15, -110, 23], [15, -112, 24], [0, -94, 22], [0, -126, 17]], variant + 3);
    for (let i = 0; i < 11; i++) { const x = -50 + i * 10, len = 26 + random() * 32, y = -84 + Math.abs(i - 5) * 1.5, s = [[x, y], [x + 2, y + len * 0.5], [x - 1, y + len]]; line(s, ink(green), 5); line(s, i % 2 ? green : light(green, 0.14), 3.2); }
  } else if (theme === 'woods' && variant > 2) pine(['#3f8a56', '#4a9450', '#358060'][variant % 3], false);
  else {
    trunk(8 + variant % 2 * 2, 58);
    const set = GREENS[theme] ?? GREENS.town, pink = (theme === 'town' || theme === 'meadow') && variant === 5, green = pink ? '#f4a3bf' : set[variant % 3], wide = 1 + (variant % 3) * 0.06;
    leafy(p, green, [[-30, -66, 21], [30, -66, 21], [0, -60, 22], [-37, -88, 20], [37, -90, 20], [-16, -86, 25], [18, -88, 25], [-20, -112, 21], [20, -114, 21], [0, -124, 19], [0, -104, 23]].map(([x, y, r]) => [x * wide + random() * 4 - 2, y + random() * 4 - 2, r]), variant + 11);
    if (variant === 4 && theme !== 'woods' && theme !== 'ruins') for (const [x, y] of [[-30, -72], [8, -64], [30, -84], [-12, -98], [16, -112], [-36, -94]]) cel(oval(x, y, 5), '#e8503f', { hi: 0.4, line: 1.2 });
  }
}

const ROCKS = { mine: '#9a8f9c', crypt: '#a49c98', keep: '#7c7488', desert: '#dca46a', shore: '#b3ada0', snowfield: '#a9bccb', marsh: '#8f9484', woods: '#9da394', ruins: '#c4b594', town: '#b0aca2', meadow: '#b0aca2' };
/** A boulder for one cell, standing on (0, 0), about 74 wide. `variant` is 0-3; the last one in dungeons is a crystal. */
export function paintRock(c, theme, variant) {
  const p = pen(c), { cel, line, fill } = p, m = ROCKS[theme] ?? ROCKS.town, deep = ['mine', 'crypt', 'keep'].includes(theme);
  if (deep && variant === 3) {
    const glow = { mine: '#6fd8f0', crypt: '#a98af0', keep: '#ff7a8a' }[theme];
    for (const [x, h, w, r] of [[-15, 36, 8, -0.35], [15, 40, 9, 0.32], [0, 60, 11, 0]]) { c.save(); c.translate(x, -4); c.rotate(r); cel(poly([[-w, 0], [-w, -h * 0.72], [0, -h], [w, -h * 0.72], [w, 0]]), glow, { hi: 0.6, dx: -w * 0.8, dy: 0 }); line([[0, -h], [w * 0.2, -h * 0.66], [w * 0.2, 0]], light(glow, 0.7), 1.2); c.restore(); }
    cel(curve([[-28, 0], [-22, -11], [0, -8], [24, -11], [30, 0], [0, 5]]), m, { hi: 0.2 });
    return;
  }
  const shapes = [[[-31, -2], [-31, -21], [-17, -40], [5, -45], [24, -31], [32, -11], [28, 0], [0, 4]], [[-33, 0], [-28, -19], [-9, -29], [14, -26], [30, -13], [33, 0], [0, 4]], [[-26, 0], [-27, -31], [-10, -57], [9, -54], [22, -31], [27, -3], [0, 4]], [[-30, 0], [-33, -14], [-16, -34], [8, -30], [16, -40], [30, -20], [31, 0], [0, 4]]];
  if (variant === 1) cel(curve([[12, 2], [13, -12], [26, -17], [38, -8], [38, 2]]), dark(m, 0.08), { hi: 0.2 });
  cel(curve(shapes[variant % 4]), m, { hi: 0.32, dx: -6, dy: -5, paint: () => { line([[-12, -34], [-5, -20], [-14, -9]], dark(m, 0.4), 1.6, 0.7); line([[10, -28], [7, -14], [15, -5]], dark(m, 0.4), 1.6, 0.7); if (theme === 'snowfield') fill(curve([[-36, -24], [-14, -60], [28, -50], [34, -24], [20, -29], [8, -22], [-6, -31], [-20, -23]]), '#fbfdff'); else if (!deep && theme !== 'desert') { fill(oval(-13, -3, 15, 6), '#7fb552', 0.85); fill(oval(16, 0, 11, 5), '#6da84c', 0.85); } } });
}

const PETALS = ['#ff86a6', '#ffd84f', '#f7f3ff', '#8fa4ff', '#ff9a58', '#c98af0'];
/** Small growth: kind is grass, flower, reed, fern, shell, pebble, bones, mushroom, sprig or ice. Stands on (0, 0), about 50 wide. */
export function paintTuft(c, kind, theme, variant) {
  const p = pen(c), { cel, line, fill } = p, random = seeded(variant * 31 + kind.length * 7), dry = { desert: '#c9b05a', snowfield: '#9fc0b8', marsh: '#93a350', shore: '#a9bd62', ruins: '#d0b45a', crypt: '#8a9a84', mine: '#8aa07c' }[theme];
  const green = dry ?? (theme === 'woods' ? '#58a045' : '#78bc4a');
  const blades = (n, tall, spread) => { for (let i = 0; i < n; i++) { const x = (random() - 0.5) * spread, h = tall * (0.6 + random() * 0.5), b = (random() - 0.5) * 12 + x * 0.3, y = -random() * 8 + 2, g = curve([[x - 2.6, y, 1], [x + b * 0.4 - 1.4, y - h * 0.6], [x + b, y - h, 1], [x + b * 0.4 + 2, y - h * 0.5], [x + 2.6, y, 1]]); fill(g, i % 3 ? green : light(green, 0.25)); line(g, dark(green, 0.5), 0.9, 0.7); } };
  if (kind === 'grass') blades(15, 27, 46);
  else if (kind === 'reed') { blades(9, 42, 32); for (const x of [-9, 3, 12]) { line([[x, 0], [x + 1, -44 - random() * 10]], dark(green, 0.2), 2); cel(oval(x + 1, -45, 3, 8), '#9a5f38', { line: 1 }); } }
  else if (kind === 'fern') for (const t of [-2.7, -2.2, -1.57, -0.95, -0.45]) { const x = Math.cos(t) * 23, y = Math.sin(t) * 25; cel(curve([[0, 0, 1], [x * 0.5 - 4, y * 0.8 - 4], [x, y, 1], [x * 0.6 + 4, y * 0.5 + 2]]), green, { line: 1, paint: () => line([[0, 0], [x, y]], light(green, 0.4), 1) }); }
  else if (kind === 'flower') { blades(7, 15, 40); for (let i = 0; i < 6; i++) { const x = -18 + i * 7.4 + random() * 4, y = -6 - random() * 17; line([[x, 1], [x, y]], dark(green, 0.2), 1.6); blossom(p, x, y, 5.4, PETALS[(variant + (i % 3 === 2 ? 2 : 0)) % PETALS.length]); } }
  else if (kind === 'mushroom') for (const [x, h, r] of [[-9, 12, 7], [6, 17, 9], [16, 8, 5]]) { cel(box(x - r * 0.34, -h, r * 0.68, h + 1, 2), LINEN, { line: 1.1 }); cel(curve([[x - r, -h + 1], [x, -h - r], [x + r, -h + 1], [x, -h + 2]]), ['#d8574a', '#b58a5a', '#8f78d0'][variant % 3], { hi: 0.4, line: 1.2 }); }
  else if (kind === 'shell') { cel(curve([[-8, 2], [-10, -5], [0, -12], [10, -5], [8, 2]]), variant % 2 ? '#ffc0ac' : '#fbe7c4', { hi: 0.4, line: 1.2, paint: () => { for (const x of [-5, 0, 5]) line([[x * 0.4, 2], [x * 1.4, -10]], '#c98a7a', 1.1); } }); if (variant > 1) { const star = []; for (let i = 0; i < 10; i++) { const t = i / 10 * 6.283 - 1.57, r = i % 2 ? 3.4 : 8.6; star.push([19 + Math.cos(t) * r, Math.sin(t) * r * 0.75]); } cel(curve(star), '#ff9a62', { line: 1.1 }); } }
  else if (kind === 'pebble') for (const [x, y, r] of [[-11, 0, 6], [3, -3, 7.6], [15, 2, 4.4]]) cel(oval(x, y, r, r * 0.68), ROCKS[theme] ?? '#b0aca2', { hi: 0.35, line: 1.1 });
  else if (kind === 'bones') { const bone = (x, y, r) => { c.save(); c.translate(x, y); c.rotate(r); line([[-9, 0], [9, 0]], ink('#efe6cf'), 4.6); line([[-9, 0], [9, 0]], '#efe6cf', 2.8); for (const k of [-1, 1]) for (const q of [-1, 1]) cel(oval(k * 10, q * 2, 2.6), '#efe6cf', { line: 1 }); c.restore(); }; bone(8, -2, 0.4); if (variant % 2) bone(-3, 2, -0.5); cel(oval(-11, -6, 8, 7.4), '#efe6cf', { line: 1.2 }); fill(oval(-14, -5, 2, 2.4), '#4a3440'); fill(oval(-8.6, -5, 2, 2.4), '#4a3440'); }
  else if (kind === 'ice') for (const [x, h, r] of [[-8, 18, -0.2], [2, 26, 0.05], [11, 15, 0.3]]) { c.save(); c.translate(x, 1); c.rotate(r); cel(poly([[-5, 0], [-4, -h * 0.7], [0, -h], [4, -h * 0.7], [5, 0]]), '#bfe6fa', { hi: 0.8, line: 1.2 }); c.restore(); }
  else { line([[0, 1], [-3, -12], [-11, -21]], '#8a6a48', 2.6); line([[-2, -9], [7, -20]], '#8a6a48', 2.2); line([[-5, -14], [2, -26]], '#8a6a48', 1.8); }
}

/* ---- Objects. The origin is the south-west corner of the ground an object covers; it is `W` wide and `D` deep. ---- */

const CLOTHS = ['#c8504a', '#4f7fc0', '#5c9c62', '#8a62b4', '#d08a3c', '#3f9298'];
/** A number that always belongs to the same object, for its colours and what lies on it. */
const number = o => o.seed ?? [...(o.id ?? o.name ?? '')].reduce((n, k) => (n * 31 + k.charCodeAt(0)) >>> 0, (o.x ?? 0) * 7 + (o.y ?? 0) * 13) % 12;

function bricks(p, x, y, w, h, m, tall = 10) {
  const random = seeded(Math.round(w * 3 + h));
  for (let b = y, row = 0; b < y + h; b += tall, row++) for (let a = x - (row % 2) * tall; a < x + w; a += tall * 2) {
    const k = random();
    if (k < 0.5) p.fill(box(a, b, tall * 2, tall), k < 0.24 ? dark(m, 0.14) : light(m, 0.16), 0.7);
    p.line([[a, b], [a, b + tall], [a + tall * 2, b + tall]], dark(m, 0.4), 1.2, 0.6);
  }
}

/** Tools for furniture: boxes seen from the front and a little from above, and the things that stand on them. */
function joiner(p) {
  const { c, cel, line, fill } = p;
  const grain = (x, y, w, h, m) => { for (let i = 0; i < w * h / 700 + 1; i++) { const a = x + ((i * 47) % 97) / 97 * w, b = y + ((i * 31) % 89) / 89 * h; line([[a, b], [a + Math.min(16, w * 0.3), b]], dark(m, 0.32), 1.1, 0.5); } };
  /** A block whose front stands at `y`: `h` tall, `d` deep. */
  const block = (x, y, w, h, d, m, { top = light(m, 0.22), front, wood = true, r = 3 } = {}) => {
    cel(box(x, y - h - d, w, h + d, r), m, { dx: 0, dy: 0, deep: 0, paint: () => {
      fill(box(x, y - h, w, h + 2), dark(m, 0.16)); fill(box(x, y - h, w, h * 0.5), m);
      fill(box(x, y - h - d, w, d), top);
      if (wood) { grain(x + 4, y - h - d + 4, w - 12, d - 6, top); grain(x + 4, y - h + 5, w - 12, h - 7, m); }
      line([[x, y - h], [x + w, y - h]], light(m, 0.6), 2, 0.9);
      front?.();
    } });
  };
  const legs = (x, y, w, h, m) => { for (const a of [x + 5, x + w - 5]) { line([[a, y - h], [a, y - 2]], ink(m), 8); line([[a, y - h], [a, y - 2]], dark(m, 0.12), 5); } };
  const candle = (x, y) => { cel(box(x - 2.6, y - 11, 5.2, 11, 1.4), '#fdf5dc', { line: 1.1 }); fill(oval(x, y - 15, 2.6, 4.4), '#ffb63c'); fill(oval(x, y - 14, 1.3, 2.4), '#fff3b8'); };
  const book = (x, y, m, r = 0) => { c.save(); c.translate(x, y); c.rotate(r); cel(box(-9, -6, 18, 12, 1.4), m, { line: 1.1 }); fill(box(-7, 4, 14, 2), LINEN); c.restore(); };
  const plate = (x, y, m) => { cel(oval(x, y, 9.6, 6), '#fbf6ea', { line: 1.1 }); fill(oval(x, y - 1, 5.6, 3.6), m); };
  const mug = (x, y) => { cel(box(x - 4, y - 10, 8, 10, 2), WOOD, { line: 1.1 }); fill(oval(x, y - 10, 4, 1.8), '#fff3d8'); };
  const goods = (x0, x1, y, seed) => { const random = seeded(seed); for (let x = x0 + 5; x < x1 - 4;) { const k = random(), m = [...CLOTHS, GOLD, '#e8dcc0'][Math.floor(random() * 8)]; if (k < 0.4) { cel(box(x - 3.6, y - 12, 7.2, 12, 2), m, { line: 1, hi: 0.4 }); fill(box(x - 1.8, y - 15, 3.6, 4), WOOD); x += 10; } else if (k < 0.7) { cel(oval(x + 1, y - 5, 5.4), m, { line: 1, hi: 0.4 }); x += 13; } else { cel(box(x - 4, y - 8, 12, 8, 1.4), m, { line: 1 }); x += 15; } } };
  const books = (x0, x1, y, h, seed) => { const random = seeded(seed); for (let x = x0; x < x1 - 4;) { const w = 4 + random() * 4, tall = h * (0.72 + random() * 0.28), m = [...CLOTHS, '#e8d3a0', '#7a4a3a'][Math.floor(random() * 8)]; if (random() < 0.08) { x += 6; continue; } fill(box(x, y - tall, w, tall, 0.8), m); line(box(x, y - tall, w, tall, 0.8), ink(m), 0.9); line([[x + 1, y - tall * 0.7], [x + w - 1, y - tall * 0.7]], GOLD, 1.1); x += w; } };
  return { block, legs, candle, book, plate, mug, goods, books };
}

/** Everything that can stand on a map. Each paints itself and may return lights: { x, y, kind, r, colour }, in the same units. */
const THINGS = {
  bed(p, W, D, o) {
    const { cel, fill, line } = p, j = joiner(p), m = CLOTHS[number(o) % 6];
    if (W > D * 1.4) { j.block(3, -6, W - 6, 13, D - 26, WOOD); cel(box(8, -D + 5, W - 16, D - 24, 6), LINEN); cel(box(36, -D + 4, W - 46, D - 20, 6), m, { hi: 0.2 }); cel(box(11, -D + 9, 22, D - 33, 7), '#ffffff', { line: 1.2 }); return; }
    j.block(3, -D + 14, W - 6, 38, 5, WOOD, { front: () => fill(box(10, -D - 14, W - 20, 18, 4), dark(WOOD, 0.24)) });
    cel(box(5, -D + 10, W - 10, D - 18, 7), LINEN);
    const n = W > 90 ? 2 : 1;
    for (let i = 0; i < n; i++) cel(box(11 + i * (W - 16) / n, -D + 15, (W - 28) / n - (n > 1 ? 2 : 0), 23, 8), '#ffffff', { line: 1.3 });
    cel(curve([[4, -D + 46, 1], [W / 2, -D + 50], [W - 4, -D + 46, 1], [W - 3, -13], [W / 2, -9], [3, -13]]), m, { hi: 0.18, dx: -4, dy: -5, paint: () => { fill(box(0, -D + 42, W, 13), light(m, 0.55)); for (let x = 16; x < W; x += 22) for (let y = -D + 72; y < -16; y += 20) fill(poly([[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]]), light(m, 0.3), 0.8); } });
    j.block(3, -1, W - 6, 13, 3, WOOD);
  },
  stove(p, W) {
    const { cel, fill, line } = p, m = '#5d5868';
    cel(box(W - 24, -112, 14, 62, 3), m, { hi: 0.2 });
    joiner(p).block(3, -3, W - 6, 38, 34, m, { wood: false, front: () => { cel(box(W / 2 - 17, -31, 34, 20, 4), '#2e2430', { line: 1.4 }); fill(oval(W / 2, -16, 13, 6), '#ff8a2c'); fill(oval(W / 2, -15, 7, 4), '#ffd95a'); } });
    for (const x of W > 90 ? [24, 62] : [20]) line(oval(x, -58, 11, 7), '#2e2430', 2.4);
    cel(curve([[W - 42, -62], [W - 41, -76], [W - 19, -76], [W - 18, -62], [W - 30, -58]]), '#c86a44', { hi: 0.4 }); line([[W - 45, -74], [W - 15, -74]], ink('#c86a44'), 3);
    return [{ x: W / 2, y: -20, kind: 'lamp', r: 2, colour: '#ff9a4a' }];
  },
  table(p, W, D, o) {
    const { cel } = p, j = joiner(p), top = -D / 2 - 14, n = Math.max(1, Math.floor(W / 64));
    j.legs(5, 0, W - 10, 22, WOOD); j.block(2, -20, W - 4, 7, D - 24, WOOD, { top: light(WOOD, 0.3) });
    if (D > 90) cel(box(W / 2 - 24, -D + 4, 48, D - 33, 3), CLOTHS[number(o) % 6], { hi: 0.2, line: 1.2 });
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * W / n; if (D > 90) { j.plate(x - 12, top - 22, '#d98a4a'); j.plate(x + 12, top + 18, '#8fbf5a'); j.mug(x + 18, top - 8); } else { j.plate(x - 9, top, '#d98a4a'); j.mug(x + 14, top + 4); } }
    j.candle(W / 2, top + 4);
    return [{ x: W / 2, y: top - 10, kind: 'lamp', r: 1.8 }];
  },
  desk(p, W) {
    const j = joiner(p), { cel, line, fill } = p;
    j.block(3, -2, W - 6, 34, 32, WOOD, { front: () => { for (const x of W > 90 ? [10, W - 42] : [16]) { cel(box(x, -29, 32, 11, 2), light(WOOD, 0.1), { line: 1.1 }); fill(oval(x + 16, -23, 2), GOLD); } } });
    fill(box(W / 2 - 17, -62, 30, 20, 1), '#fff9e8'); for (const y of [-57, -52, -47]) line([[W / 2 - 13, y], [W / 2 + 6 + (y % 3), y]], '#8a7a90', 1.2);
    if (W > 90) { j.book(20, -52, CLOTHS[0], -0.2); j.book(19, -58, CLOTHS[1], 0.1); }
    j.candle(W - 15, -48); line([[W / 2 + 13, -46], [W / 2 + 19, -66]], LINEN, 3);
    return [{ x: W - 15, y: -64, kind: 'lamp', r: 2.4 }];
  },
  chair(p, W, D, o) {
    const j = joiner(p), { cel, line } = p, m = '#b27c48', x = 13, w = W - 26;
    const back = y => cel(box(x, y - 46, w, 32, 5), m, { hi: 0.2, paint: () => { for (const a of [0.28, 0.5, 0.72]) line([[x + w * a, y - 40], [x + w * a, y - 16]], dark(m, 0.4), 3); } });
    if (o.dir === 0) back(-22);
    j.legs(x, -5, w, 15, m); j.block(x, -14, w, 5, 24, m, { top: '#d8695a', wood: false });
    if (o.dir === 2) back(-7);
    if (o.dir === 1 || o.dir === 3) cel(box(o.dir === 1 ? x + w - 7 : x, -68, 7, 57, 3), m, { hi: 0.2 });
  },
  bench(p, W, D, o) {
    const j = joiner(p), { cel, line } = p, m = '#b27c48';
    if (o.dir === 1 || o.dir === 3) { j.block(14, -6, W - 28, 14, D - 26, m); return; }
    const back = y => { for (const x of [9, W - 9]) { line([[x, y], [x, y - 32]], ink(m), 7); line([[x, y], [x, y - 32]], m, 4.4); } for (const q of [20, 32]) cel(box(3, y - q - 3, W - 6, 8, 3), m, { hi: 0.2 }); };
    if (o.dir === 0) back(-24);
    j.legs(5, -5, W - 10, 14, m); j.block(3, -14, W - 6, 5, 20, m);
    if (o.dir === 2) back(-10);
  },
  pew(p, W, D, o) {
    const j = joiner(p), m = '#9c6438';
    if (o.dir === 2) { j.block(3, -8, W - 6, 13, 24, m, { top: light(m, 0.3) }); j.block(1, -3, W - 2, 42, 5, m); } else { j.block(1, -30, W - 2, 26, 5, m); j.block(3, -5, W - 6, 13, 22, m, { top: light(m, 0.3) }); }
    for (const x of [0, W - 9]) p.cel(box(x, -48, 9, 46, 3), dark(m, 0.1), { hi: 0.3 });
  },
  counter(p, W, D, o) {
    const j = joiner(p), { line, fill, cel } = p;
    j.block(1, -2, W - 2, 40, 30, WOOD, { top: '#e0b27a', front: () => { for (let x = 32; x < W; x += 32) line([[x, -38], [x, -3]], dark(WOOD, 0.5), 1.6); line([[0, -10], [W, -10]], dark(WOOD, 0.45), 1.6); } });
    for (let i = 0; i < Math.floor(W / 64); i++) { const x = i * 64 + 32, k = (i + (o.x ?? 0)) % 3; if (k === 0) { j.mug(x - 7, -51); j.mug(x + 9, -46); } else if (k === 1) j.plate(x, -54, '#e0a050'); else { cel(box(x - 13, -66, 26, 17, 3), '#c98a4a', { line: 1.2 }); fill(oval(x - 5, -65, 5), '#e8604c'); fill(oval(x + 5, -66, 5), '#8fc05a'); } }
  },
  shelf(p, W, D, o) {
    const { fill, line } = p, j = joiner(p);
    j.block(1, -4, W - 2, 92, 9, WOOD, { front: () => { fill(box(6, -91, W - 12, 84, 2), dark(WOOD, 0.5)); for (const y of [-64, -36, -8]) { j.goods(6, W - 6, y, number(o) + y); fill(box(4, y, W - 8, 5), light(WOOD, 0.15)); line([[4, y + 5], [W - 4, y + 5]], ink(WOOD), 1.1); } } });
  },
  bookcase(p, W, D, o) {
    const { fill, line } = p, j = joiner(p), m = '#8f5a36';
    j.block(1, -4, W - 2, 104, 9, m, { front: () => { for (let x = 0; x < W - 4; x += 64) { fill(box(x + 6, -102, 53, 94, 2), dark(m, 0.55)); for (const y of [-72, -40, -9]) { j.books(x + 7, x + 58, y, 25, number(o) + x + y); fill(box(x + 4, y, 57, 4.6), light(m, 0.15)); line([[x + 4, y + 4.6], [x + 61, y + 4.6]], ink(m), 1); } } } });
  },
  bath(p, W) {
    const { cel, fill } = p, x = W / 2;
    for (const a of [18, W - 18]) cel(oval(a, -3, 7, 5), GOLD, { line: 1.2 });
    cel(box(5, -42, W - 10, 40, 18), '#f7f4ee', { hi: 0.4 }); cel(oval(x, -44, x - 4, 19), '#ffffff', { line: 1.6 }); cel(oval(x, -43, x - 13, 13), '#7fd0e8', { hi: 0.4, line: 1.2 });
    for (const [a, y, r] of [[x - 30, -47, 8], [x - 18, -52, 6], [x + 28, -46, 7], [x + 17, -50, 5]]) if (a > 14 && a < W - 14) fill(oval(a, y, r), '#ffffff', 0.9);
    cel(box(W - 27, -74, 6, 22, 2), GOLD, { line: 1.2 }); cel(box(W - 38, -76, 17, 6, 3), GOLD, { line: 1.2 });
  },
  toilet(p, W) { const { cel, fill } = p, x = W / 2; cel(box(x - 18, -66, 36, 30, 5), '#f7f4ee', { hi: 0.3 }); fill(oval(x + 10, -60, 2.6), GOLD); cel(curve([[x - 13, -30], [x - 11, -5, 1], [x + 11, -5, 1], [x + 13, -30]]), '#f2eee6'); cel(oval(x, -32, 19, 13), WOOD, { hi: 0.3 }); fill(oval(x, -32, 11, 7), '#8fd0e4'); },
  mirror(p, W) { const { cel, fill, line } = p, x = W / 2, g = oval(x, -53, 17, 36); for (const k of [-1, 1]) line([[x + k * 12, -14], [x + k * 18, 0]], ink(WOOD), 6); cel(oval(x, -53, 23, 43), GOLD, { hi: 0.4 }); fill(g, '#bfe6f0'); p.inside(g, () => fill(poly([[x - 22, -40], [x + 10, -92], [x + 18, -84], [x - 14, -26]]), '#ffffff', 0.65)); line(g, ink(GOLD), 1.2); },
  wardrobe(p, W) { const { cel, line, fill } = p, m = '#9c6440'; joiner(p).block(2, -4, W - 4, 104, 12, m, { front: () => { for (const x of [8, W / 2 + 2]) cel(box(x, -100, W / 2 - 10, 82, 4), light(m, 0.1), { line: 1.4, paint: () => line(box(x + 4, -95, W / 2 - 18, 32, 3), dark(m, 0.35), 1.4) }); for (const x of [W / 2 - 5, W / 2 + 5]) fill(oval(x, -58, 2.4), GOLD); } }); },
  chest(p, W) { const { cel, line, fill } = p, x = W / 2, m = '#b0763c'; cel(box(x - 24, -26, 48, 24, 3), m, { hi: 0.1 }); cel(curve([[x - 25, -24, 1], [x - 25, -38], [x - 16, -46], [x + 16, -46], [x + 25, -38], [x + 25, -24, 1]]), light(m, 0.1), { hi: 0.25 }); for (const a of [-17, 17]) { line([[x + a, -45], [x + a, -3]], ink(GOLD), 6.4); line([[x + a, -45], [x + a, -3]], GOLD, 4); } cel(box(x - 6, -30, 12, 13, 2.4), GOLD, { line: 1.3 }); fill(oval(x, -24, 2), COAL); },
  stage(p, W, D) {
    const { cel, line } = p, m = '#c08a50', red = '#b83a44', swag = [];
    joiner(p).block(2, -2, W - 4, 14, D - 18, m, { wood: false, top: '#d8a566' });
    for (let x = 26; x < W; x += 26) line([[x, -D + 2], [x, -17]], dark(m, 0.35), 1.4, 0.7);
    for (let x = 20; x < W; x += 40) cel(oval(x, -8, 5), GOLD, { line: 1.1, hi: 0.5 });
    for (const x of [0, W - 26]) cel(box(x, -D - 72, 26, 74, 4), red, { hi: 0.2, paint: () => { for (const a of [8, 17]) line([[x + a, -D - 70], [x + a, -D]], dark(red, 0.4), 2, 0.7); } });
    for (let i = 0; i <= 5; i++) swag.push([W - i * W / 5, -D - 62, 1], [W - (i + 0.5) * W / 5, -D - 48]);
    cel(curve([[0, -D - 78, 1], [W, -D - 78, 1], ...swag.slice(0, 11)]), '#cf4a50', { hi: 0.2 });
  },
  instrument(p, W) {
    const { line, fill } = p, j = joiner(p), m = '#7a4a34';
    j.block(3, -3, W - 6, 64, 14, m, { front: () => { fill(box(8, -58, W - 16, 24, 3), dark(m, 0.25)); line([[14, -46], [W - 14, -46]], GOLD, 1.4); } });
    j.block(1, -26, W - 2, 6, 12, m, { wood: false, top: '#fffaf0' });
    for (let x = 6; x < W; x += 5) line([[x, -43], [x, -33]], '#9a90a0', 1); for (let i = 0; i < W / 5 - 1; i++) if (i % 7 !== 2 && i % 7 !== 6) line([[8.5 + i * 5, -43], [8.5 + i * 5, -38]], '#2e2434', 2.8);
    fill(poly([[W / 2 - 11, -88], [W / 2 + 11, -90], [W / 2 + 11, -74], [W / 2 - 11, -72]]), '#fff9e8');
  },
  easel(p, W) { const { cel, line, fill } = p, x = W / 2; for (const a of [-20, 20, 2]) { line([[x + a * 0.2, -88], [x + a, 0]], ink(WOOD), 6); line([[x + a * 0.2, -88], [x + a, 0]], WOOD, 3.6); } cel(box(x - 24, -80, 48, 42, 2), '#fffaf0'); p.inside(box(x - 21, -77, 42, 36), () => { fill(box(x - 24, -80, 48, 22), '#9fd6f0'); fill(oval(x - 8, -46, 24, 14), '#7fbf5a'); fill(oval(x + 16, -44, 18, 11), '#5fa552'); fill(oval(x + 11, -69, 5), '#ffd95a'); }); line([[x - 24, -36], [x + 24, -36]], WOOD, 5); },
  fireplace(p, W, D, o) {
    const { cel, fill, line } = p, m = '#b3a598', forge = o.id === 'forge';
    cel(curve([[12, -88, 1], [W * 0.22, -128], [W * 0.24, -170, 1], [W * 0.76, -170, 1], [W * 0.78, -128], [W - 12, -88, 1]]), dark(m, 0.08), { dx: -5 });
    cel(box(2, -90, W - 4, 88, 5), m, { dx: -4, hi: 0.1, paint: () => bricks(p, 2, -90, W - 4, 88, m, 11) });
    const hole = curve([[W * 0.2, -4, 1], [W * 0.2, -46], [W / 2, -64], [W * 0.8, -46], [W * 0.8, -4, 1]]);
    fill(hole, '#2b1a22'); p.inside(hole, () => { fill(oval(W / 2, -4, W * 0.32, 30), '#ff7a24', 0.55); fill(oval(W / 2, -2, W * 0.2, 18), '#ffc64a', 0.7); }); line(hole, ink(m), 2.4);
    for (const k of [-1, 1]) { line([[W / 2 - k * 20, -8], [W / 2 + k * 18, -13]], ink(WOOD), 10); line([[W / 2 - k * 20, -8], [W / 2 + k * 18, -13]], '#8a5434', 7); }
    joiner(p).block(-2, -88, W + 4, 8, 6, forge ? '#7a7484' : WOOD);
    if (forge) { line([[W - 24, -92], [W - 24, -60]], STEEL, 4); line([[W - 32, -92], [W - 32, -66]], STEEL, 3); } else { joiner(p).candle(18, -97); cel(oval(W - 22, -106, 8, 9), '#6fb0d8', { hi: 0.4, line: 1.2 }); }
    return [{ x: W / 2, y: -14, kind: 'fire', r: 4.4, size: Math.min(34, W / 5.2) }];
  },
  fountain(p, W, D) {
    const { cel, fill, line } = p, m = '#d6cfc4', x = W / 2, y = -D / 2, rx = W / 2 - 4, ry = D / 2 - 6;
    cel(oval(x, y + 9, rx, ry), dark(m, 0.18)); cel(oval(x, y - 4, rx, ry), m, { hi: 0.4 }); cel(oval(x, y - 3, rx - 13, ry - 11), '#58b8e0', { hi: 0.3 });
    for (const k of [0.55, 0.78]) line(oval(x, y - 3, (rx - 13) * k, (ry - 11) * k), '#d8f4ff', 1.6, 0.8);
    cel(curve([[x - 12, y + 4], [x - 7, y - 34], [x + 7, y - 34], [x + 12, y + 4], [x, y + 9]]), m, { hi: 0.4 }); cel(oval(x, y - 37, rx * 0.44, ry * 0.3), m, { hi: 0.5 }); fill(oval(x, y - 39, rx * 0.36, ry * 0.2), '#7fd0f0');
    cel(curve([[x - 6, y - 38], [x - 5, y - 62], [x, y - 70], [x + 5, y - 62], [x + 6, y - 38]]), m, { hi: 0.4 }); cel(oval(x, y - 74, 9), GOLD, { hi: 0.6 });
    for (const k of [-1, 1]) for (const q of [0.5, 0.9]) line([[x, y - 72], [x + k * rx * 0.3 * q, y - 74 + 12 * (1 - q)], [x + k * rx * 0.52 * q, y - 6]], '#dff6ff', 3, 0.75);
    return [{ x, y: y - 40, kind: 'water' }];
  },
  well(p, W, D) {
    const { cel, line, fill } = p, m = '#b9b2a8', x = W / 2, r = Math.min(W, D) / 2 - 5, y = -r * 0.75, red = '#c8604a';
    for (const k of [-1, 1]) { line([[x + k * r * 0.82, y], [x + k * r * 0.82, y - 78]], ink(WOOD), 9); line([[x + k * r * 0.82, y], [x + k * r * 0.82, y - 78]], WOOD, 6); }
    cel(curve([[x - r, y - 14, 1], [x - r, y + 10], [x, y + r * 0.75], [x + r, y + 10], [x + r, y - 14, 1]]), m, { dx: -5, paint: () => bricks(p, x - r, y - 14, r * 2, r + 20, m, 10) });
    cel(oval(x, y - 14, r, r * 0.52), light(m, 0.2)); fill(oval(x, y - 14, r * 0.76, r * 0.36), '#2f5f86'); fill(oval(x - r * 0.2, y - 16, r * 0.3, r * 0.1), '#9fdcf4', 0.8);
    line([[x - r, y - 58], [x + r, y - 58]], ink(WOOD), 7); line([[x - r, y - 58], [x + r, y - 58]], WOOD, 4.4); line([[x, y - 58], [x, y - 30]], '#d8c08a', 2); cel(box(x - 8, y - 34, 16, 14, 3), WOOD, { line: 1.3 });
    cel(poly([[x - r - 9, y - 72], [x, y - 108], [x + r + 9, y - 72], [x + r + 3, y - 64], [x - r - 3, y - 64]]), red, { hi: 0.2, paint: () => { for (let i = 0; i < 4; i++) line([[x - r - 10, y - 98 + i * 10], [x + r + 10, y - 98 + i * 10]], dark(red, 0.4), 1.3, 0.8); } });
  },
  lamp(p, W) {
    const { cel, line } = p, x = W / 2, m = '#5a5468';
    cel(curve([[x - 11, 0], [x - 6, -9], [x + 6, -9], [x + 11, 0]]), m, { hi: 0.3 }); line([[x, -8], [x, -92]], ink(m), 8); line([[x, -8], [x, -92]], m, 5); line([[x - 1, -8], [x - 1, -92]], light(m, 0.4), 1.4);
    cel(box(x - 10, -120, 20, 27, 4), '#ffe08a', { hi: 0.7, line: 1.8 }); line([[x, -120], [x, -94]], ink(m), 1.5); cel(poly([[x - 14, -119], [x, -135], [x + 14, -119]]), m, { hi: 0.4 }); cel(box(x - 12, -95, 24, 5, 2), m);
    return [{ x, y: -106, kind: 'lamp', r: 5.4 }];
  },
  sign(p, W) { const { cel, line } = p, x = W / 2; line([[x, 0], [x, -44]], ink(WOOD), 9); line([[x, 0], [x, -44]], WOOD, 6); cel(poly([[x - 28, -66], [x + 20, -66], [x + 31, -52], [x + 20, -38], [x - 28, -38]]), '#d8a468', { hi: 0.3, paint: () => { for (const y of [-59, -52, -45]) line([[x - 21, y], [x + 15, y]], dark(WOOD, 0.5), 2.2); } }); },
  board(p, W) {
    const { cel, line, fill, c } = p, random = seeded(W + 3);
    for (const x of [9, W - 9]) { line([[x, 0], [x, -84]], ink(WOOD), 9); line([[x, 0], [x, -84]], WOOD, 6); }
    cel(box(3, -82, W - 6, 58, 3), '#d2a06a', { hi: 0.1 });
    for (let x = 9; x < W - 17; x += 19) for (const y of [-75, -51]) { const m = ['#fff9e6', '#ffe9b8', '#e4f0ff'][Math.floor(random() * 3)]; c.save(); c.translate(x + 8, y + 9); c.rotate((random() - 0.5) * 0.24); fill(box(-7.4, -9, 15, 20, 1), m); line(box(-7.4, -9, 15, 20, 1), ink(m), 0.9); for (const q of [-3, 1, 5]) line([[-5, q], [4, q]], '#8a7a8a', 1.1); fill(oval(0, -7.4, 1.9), '#d8453c'); c.restore(); }
    cel(poly([[-4, -80], [W / 2, -100], [W + 4, -80], [W + 4, -74], [-4, -74]]), '#b85a48', { hi: 0.2 });
  },
  stall(p, W, D, o) {
    const { cel, line, fill } = p, m = CLOTHS[number(o) % 6], fish = /fish/i.test(o.name ?? ''), fruit = /fruit|flower/i.test(o.name ?? ''), random = seeded(number(o)), scallop = [], n = Math.round(W / 16);
    for (const x of [6, W - 6]) { line([[x, -40], [x, -116]], ink(WOOD), 8); line([[x, -40], [x, -116]], WOOD, 5); }
    joiner(p).block(2, -2, W - 4, 34, 28, WOOD, { front: () => { for (let x = 24; x < W; x += 24) line([[x, -33], [x, -2]], dark(WOOD, 0.45), 1.5); } });
    for (let x = 8; x < W - 30; x += 38) { cel(box(x, -58, 34, 22, 3), '#c48a50', { line: 1.3 }); for (let i = 0; i < 7; i++) { const a = x + 5 + (i % 4) * 8, b = -54 + Math.floor(i / 4) * 8, k = fruit ? ['#e8503f', '#f7a83c', '#8fc64e', '#ffd84f'][(x + i) % 4] : fish ? '#8fc4d8' : [...CLOTHS, GOLD][Math.floor(random() * 7)]; cel(fish ? oval(a, b, 6, 3) : oval(a, b, 4.8), k, { line: 1, hi: 0.5 }); } }
    for (let i = 0; i <= n; i++) scallop.push([W + 7 - i * (W + 14) / n, -100, 1], [W + 7 - (i + 0.5) * (W + 14) / n, -89]);
    cel(curve([[4, -140, 1], [W - 4, -140, 1], ...scallop.slice(0, n * 2 + 1)]), m, { dx: 0, dy: -3, paint: () => { for (let i = 0; i < n; i += 2) { const a = -7 + i * (W + 14) / n; fill(poly([[4 + i * (W - 8) / n, -142], [4 + (i + 1) * (W - 8) / n, -142], [a + (W + 14) / n, -84], [a, -84]]), LINEN); } fill(box(-10, -104, W + 20, 20), '#40204a', 0.14); } });
  },
  tent(p, W, D, o) {
    const { cel, line } = p, name = o.name ?? '', m = /blue/i.test(name) ? '#4a7fc0' : /red/i.test(name) ? '#c8504a' : /ice/i.test(name) ? '#8fb0c8' : '#d8b070', x = W / 2, h = Math.min(150, 74 + W * 0.3);
    cel(curve([[x, -h - D * 0.42, 1], [W * 0.82, -D * 0.72], [W + 3, -D * 0.3, 1], [W - 4, -6], [x, -h, 1], [4, -6], [-3, -D * 0.3, 1], [W * 0.18, -D * 0.72]]), dark(m, 0.08), { dx: -6 });
    cel(curve([[x, -h - 4, 1], [W * 0.74, -h * 0.5], [W - 3, -3, 1], [x, 2], [3, -3, 1], [W * 0.26, -h * 0.5]]), m, { hi: 0.18, dx: -7, paint: () => { for (const k of [-0.3, -0.62, 0.3, 0.62]) line([[x, -h], [x + k * W * 0.5, -h * 0.4], [x + k * W * 0.86, 4]], light(m, 0.5), 5, 0.6); } });
    cel(curve([[x, -h * 0.72, 1], [x + 9, -h * 0.35], [x + 21, 0, 1], [x - 21, 0, 1], [x - 9, -h * 0.35]]), '#4a2f3a', { deep: 0.5 });
    for (const k of [-1, 1]) cel(curve([[x, -h * 0.74, 1], [x + k * 12, -h * 0.36], [x + k * 25, 1, 1], [x + k * 33, 0, 1], [x + k * 14, -h * 0.4]]), light(m, 0.3), { line: 1.3 });
    line([[x, -h - 4], [x, -h - 24]], ink(WOOD), 4); cel(poly([[x, -h - 24], [x + 19, -h - 18], [x, -h - 11]]), GOLD, { line: 1.3 });
    return [{ x, y: -h * 0.3, kind: 'lamp', r: 2.6 }];
  },
  hut(p, W, D, o) {
    const { cel, line, fill } = p, x = W / 2, name = (o.id ?? '') + (o.name ?? ''), wall = /marsh|morwen/i.test(name) ? '#a08a6e' : '#e6cc9c', roof = /marsh|morwen/i.test(name) ? '#8c8a54' : /willow/i.test(name) ? '#8fae52' : '#e0b45c', h = 78, door = '#9a6238', lights = [];
    cel(curve([[9, -h, 1], [W - 9, -h, 1], [W - 6, -3, 1], [x, 2], [6, -3, 1]]), wall, { dx: -6, paint: () => { for (let a = 14; a < W; a += 17) line([[a, -h], [a, 0]], dark(wall, 0.3), 1.8, 0.7); } });
    cel(curve([[x - 17, 0, 1], [x - 17, -42], [x, -56], [x + 17, -42], [x + 17, 0, 1]]), door, { hi: 0.12, paint: () => { for (const a of [-7, 5]) line([[x + a, -56], [x + a, 0]], dark(door, 0.4), 1.4); } }); fill(oval(x + 10, -24, 2.4), GOLD);
    for (const a of [31, W - 31]) { cel(oval(a, -38, 11), '#8fd0e8', { hi: 0.5, line: 2.6 }); line([[a, -49], [a, -27]], ink(WOOD), 1.8); line([[a - 11, -38], [a + 11, -38]], ink(WOOD), 1.8); lights.push({ x: a, y: -38, kind: 'window', w: 10, h: 10 }); }
    const top = -D - 58, hem = [], span = 24 - h - top; for (let i = 0; i <= 12; i++) hem.push([W + 14 - i * (W + 28) / 12, -h + 16 + Math.sin(i / 12 * 3.14) * 9 + (i % 2) * 5, 1]);
    cel(curve([[x, top, 1], [W * 0.86, -h - (D + 58 - h) * 0.42], ...hem, [W * 0.14, -h - (D + 58 - h) * 0.42]]), roof, { hi: 0.2, dx: -9, dy: -5, paint: () => { const random = seeded(W); for (let i = 0; i < W * 0.9; i++) { const u = random(), v = random(), a = x + (u - 0.5) * (W + 28) * v, b = top + span * v; line([[a, b], [a + (u - 0.5) * 9, b + 13]], random() < 0.5 ? light(roof, 0.35) : dark(roof, 0.35), 1.7, 0.65); } for (const v of [0.4, 0.72]) line([[x - (W + 20) * v / 2, top + span * v], [x, top + span * v + 9], [x + (W + 20) * v / 2, top + span * v]], dark(roof, 0.45), 2, 0.6); } });
    cel(oval(x, top + 3, 10, 6), dark(roof, 0.2));
    return lights;
  },
  house: (p, W, D, o) => paintHouse(p, W, D, o),
  'tree-big'(p, W, D, o) {
    const { cel, line } = p, x = W / 2, k = W / 128, willow = /willow/i.test(o.name ?? ''), folk = o.id === 'folk-tree', bark = '#94633f', green = willow ? '#96b455' : folk ? '#58b070' : '#64a646', lights = [];
    cel(curve([[x - 23 * k, -92 * k, 1], [x - 17 * k, -46 * k], [x - 52 * k, -5], [x - 25 * k, -8], [x - 8 * k, 1], [x + 9 * k, -7], [x + 28 * k, 1], [x + 50 * k, -9], [x + 18 * k, -48 * k], [x + 24 * k, -92 * k, 1]]), bark, { dx: -8 * k, paint: () => { for (const a of [-12, -3, 8, 15]) line([[x + a * k, -92 * k], [x + a * 0.8 * k, -44 * k], [x + a * 1.9 * k, 0]], dark(bark, 0.38), 2.2, 0.6); } });
    if (folk) { cel(curve([[x - 14, -6, 1], [x - 14, -38], [x, -50], [x + 14, -38], [x + 14, -6, 1]]), '#c8804a', { hi: 0.2 }); line([[x - 4, -48], [x - 4, -6]], dark(bark, 0.5), 1.4); }
    leafy(p, green, [[-64, -106, 34], [64, -106, 34], [0, -98, 36], [-40, -132, 38], [42, -134, 38], [0, -128, 40], [-70, -140, 28], [72, -142, 28], [-28, -168, 34], [30, -170, 34], [0, -188, 30]].map(([a, b, r]) => [x + a * k, b * k, r * k]), W);
    if (willow) { const random = seeded(8); for (let i = 0; i < 26; i++) { const a = x + (-88 + i * 7) * k, b = (-112 + Math.abs(i - 12.5) * 0.6) * k, len = (42 + random() * 54) * k, s = [[a, b], [a + 3, b + len * 0.5], [a - 2, b + len]]; line(s, ink(green), 7); line(s, i % 2 ? green : light(green, 0.16), 4.6); } }
    if (folk) for (const [a, b] of [[-58, -84], [-20, -76], [32, -78], [66, -88]]) { line([[x + a * k, (b - 14) * k], [x + a * k, b * k]], '#6a4a38', 2); cel(oval(x + a * k, b * k + 7, 8), '#ffd878', { hi: 0.7, line: 1.5 }); lights.push({ x: x + a * k, y: b * k + 7, kind: 'lamp', r: 2.6 }); }
    return lights;
  },
  /** `stage`: 0 bare earth, 1 to 3 growing, 4 ripe. `fruit` is the colour of what grows. */
  crop(p, W, D, o) {
    const { cel, line } = p, stage = o.stage ?? 4, kind = number(o) % 4, green = '#6cb04a', ripe = o.fruit ?? ['#e8503f', '#f49a3c', '#e59ad0', '#f0c84a'][kind];
    if (!stage) return;
    for (const [x, y] of [[17, -34], [46, -36], [18, -9], [47, -7]]) {
      const h = 5 + stage * 7;
      for (const k of [-1, 0, 1]) cel(curve([[x, y, 1], [x + k * 9 - 3, y - h * 0.6], [x + k * 12, y - h, 1], [x + k * 8 + 4, y - h * 0.5]]), k ? green : light(green, 0.2), { line: 1.1 });
      if (stage < 4) continue;
      if (kind === 0) for (const [a, b] of [[-6, -9], [6, -13], [0, -21]]) cel(oval(x + a, y + b, 4.4), ripe, { hi: 0.4, line: 1 });
      else if (kind === 3) for (const a of [-5, 0, 5]) { line([[x + a, y - 10], [x + a * 1.4, y - 29]], '#c9a03c', 1.6); cel(oval(x + a * 1.4, y - 31, 3, 7), ripe, { line: 1, hi: 0.4 }); }
      else cel(oval(x, y - 4, 8, 6.8), ripe, { hi: 0.4, line: 1.2, paint: () => { for (const a of [-3, 0, 3]) line([[x + a, y - 10], [x + a * 1.4, y + 3]], dark(ripe, 0.25), 1); } });
    }
  },
  'fishing-spot'(p, W, D) { const { line, fill } = p; for (const r of [10, 19, 28]) line(oval(W / 2, -D / 2, r, r * 0.55), '#ffffff', 2.2, 0.75 - r * 0.014); fill(curve([[24, -36], [34, -40], [42, -35], [47, -39, 1], [47, -30, 1], [42, -33], [34, -30]]), '#2f6f98', 0.65); },
  anvil(p, W) { const { cel, c } = p, x = W / 2, m = '#7d8496'; cel(box(x - 15, -21, 30, 20, 4), WOOD); cel(curve([[x - 30, -41], [x - 13, -45, 1], [x + 21, -45, 1], [x + 21, -36, 1], [x + 10, -31], [x + 8, -23], [x + 15, -18, 1], [x - 13, -18, 1], [x - 7, -24], [x - 10, -32], [x - 24, -35]]), m, { hi: 0.6 }); c.save(); c.translate(x - 3, -47); c.rotate(-0.3); c.scale(0.8, 0.8); paintWeapon(c, { kind: 'mace', colour: '#8f97a8', colour2: '#8f97a8' }); c.restore(); },
  cauldron(p, W) {
    const { cel, line } = p, x = W / 2, m = '#544e62', brew = '#7fe07a';
    for (const k of [-1, 1]) { line([[x - k * 18, -4], [x + k * 16, -1]], ink(WOOD), 9); line([[x - k * 18, -4], [x + k * 16, -1]], '#94603a', 6); }
    cel(curve([[x - 22, -40], [x - 28, -22], [x - 15, -5], [x + 15, -5], [x + 28, -22], [x + 22, -40]]), m, { hi: 0.3 }); cel(oval(x, -41, 25, 10), dark(m, 0.1), { hi: 0.4 }); cel(oval(x, -41, 19, 6.6), brew, { hi: 0.5, line: 1.2 }); for (const [a, b, r] of [[-8, -46, 4], [5, -49, 5], [12, -43, 3]]) cel(oval(x + a, b, r), '#b0f59a', { line: 1, hi: 0.6 });
    return [{ x, y: -48, kind: 'magic', r: 2.6, colour: brew }, { x, y: -1, kind: 'fire', r: 2, size: 11 }];
  },
  altar(p, W, D) {
    const { cel, line, fill } = p, j = joiner(p), cloth = '#b8434e', x = W / 2, lights = [{ x, y: -62, kind: 'fire', r: 3.4, size: 17 }];
    if (W < 70) { j.block(4, -4, W - 8, 34, D - 44, '#a9a2ae', { wood: false }); return; }
    j.block(3, -3, W - 6, 36, 30, '#d9d2c6', { wood: false });
    cel(poly([[x - 36, -68], [x + 36, -68], [x + 36, -20], [x, -10], [x - 36, -20]]), cloth, { hi: 0.15, paint: () => line([[x - 36, -21], [x, -12], [x + 36, -21]], GOLD, 4) }); fill(poly([[x, -36], [x + 7, -28], [x, -18], [x - 7, -28]]), GOLD);
    cel(curve([[x - 13, -50], [x - 16, -62], [x + 16, -62], [x + 13, -50], [x, -46]]), GOLD, { hi: 0.5 });
    for (const a of [20, W - 20]) { j.candle(a - 6, -46); j.candle(a + 6, -50); lights.push({ x: a, y: -62, kind: 'lamp', r: 2.4 }); }
    return lights;
  },
  grave(p, W, D, o) { const { cel, line, fill } = p, x = W / 2, m = '#b4b0b2', k = number(o) % 3; fill(oval(x, -1, 23, 8), '#6f9a4a', 0.5); if (k === 1) cel(poly([[x - 6, -4], [x - 6, -30], [x - 19, -30], [x - 19, -42], [x - 6, -42], [x - 6, -56], [x + 6, -56], [x + 6, -42], [x + 19, -42], [x + 19, -30], [x + 6, -30], [x + 6, -4]]), m, { hi: 0.4 }); else { cel(k ? box(x - 19, -44, 38, 42, 4) : curve([[x - 19, -2, 1], [x - 19, -34], [x, -52], [x + 19, -34], [x + 19, -2, 1]]), m, { hi: 0.35 }); for (const y of [-32, -25, -18]) line([[x - 10, y], [x + 10 + (y % 3) * 2, y]], dark(m, 0.42), 1.8); } fill(oval(x - 11, -4, 9, 5), '#7fb552', 0.9); blossom(p, x + 11, -4, 5, '#ff9ab0'); },
  statue(p, W) {
    const { cel, line, fill, c } = p, k = Math.min(W, 150) / 64, m = '#ccc6ba'; c.save(); c.translate(W / 2, -3); c.scale(k, k);
    cel(box(-24, -20, 48, 20, 2), dark(m, 0.1), { hi: 0.3 }); cel(box(-19, -28, 38, 9, 2), m, { hi: 0.4 });
    cel(curve([[-13, -28, 1], [-15, -58], [-10, -74], [10, -74], [15, -58], [13, -28, 1]]), m, { hi: 0.4, dx: -4, paint: () => { for (const a of [-6, 1, 7]) line([[a, -62], [a * 1.3, -28]], dark(m, 0.35), 1.5, 0.7); } }); cel(oval(0, -83, 9, 10), m, { hi: 0.4 });
    for (const s of [[[-12, -70], [-20, -58], [-17, -46]], [[12, -70], [19, -78], [21, -92]]]) { line(s, ink(m), 8.4); line(s, m, 5.8); } cel(box(17, -106, 9, 13, 2), GOLD, { hi: 0.6, line: 1.3 }); fill(oval(-14, -22, 9, 4), '#7fb552', 0.8); c.restore();
  },
  dummy(p, W) { const { cel, line } = p, x = W / 2, m = '#e6c67c'; for (const [s, w] of [[[[x, 0], [x, -30]], 7], [[[x - 29, -58], [x + 29, -58]], 6]]) { line(s, ink(WOOD), w + 3); line(s, WOOD, w); } cel(curve([[x - 15, -68], [x - 17, -42], [x - 10, -24], [x + 10, -24], [x + 17, -42], [x + 15, -68]]), m, { hi: 0.3, paint: () => line([[x - 20, -50], [x + 20, -47]], '#a8683c', 3.4) }); line(oval(x, -52, 8), '#d8453c', 2.6); line(oval(x, -52, 3), '#d8453c', 2.6); cel(oval(x, -80, 13, 13), m, { hi: 0.3 }); for (const k of [-5, 5]) { line([[x + k - 2, -83], [x + k + 2, -79]], '#4a3038', 1.8); line([[x + k + 2, -83], [x + k - 2, -79]], '#4a3038', 1.8); } },
  fence(p, W) { const { cel, line } = p, m = '#c1905a'; for (const y of [-17, -31]) { line([[0, y], [W, y]], ink(m), 8); line([[0, y], [W, y]], m, 5.2); line([[0, y - 1.4], [W, y - 1.4]], light(m, 0.4), 1.5); } for (const x of [12, 38]) cel(poly([[x, -2], [x, -41], [x + 6.5, -49], [x + 13, -41], [x + 13, -2]]), m, { hi: 0.3 }); },
  barrel(p, W) { const { cel, line } = p, x = W / 2, m = '#b47c46'; cel(curve([[x - 18, -44], [x - 23, -23], [x - 17, -3], [x + 17, -3], [x + 23, -23], [x + 18, -44]]), m, { hi: 0.2, dx: -4, paint: () => { for (const a of [-10, 0, 10]) line([[x + a * 0.9, -46], [x + a * 1.2, -23], [x + a * 0.9, -2]], dark(m, 0.4), 1.4); for (const y of [-35, -12]) line([[x - 24, y], [x, y + 3], [x + 24, y]], '#6d6a7a', 4.6); } }); cel(oval(x, -45, 18.4, 7.4), light(m, 0.2)); },
  crate(p, W) { const { line } = p, m = '#c8935a'; joiner(p).block(9, -3, W - 18, 32, 20, m, { front: () => { line([[12, -32], [W - 12, -6]], dark(m, 0.35), 5); line([[12, -32], [W - 12, -6]], light(m, 0.1), 3); for (const x of [13, W - 13]) line([[x, -33], [x, -3]], dark(m, 0.3), 3); } }); },
  rug(p, W, D, o) { const { cel, line, fill } = p, m = CLOTHS[number(o) % 6], x = W / 2, y = -D / 2; for (let b = -D + 9; b < -5; b += 7) for (const a of [2, W - 2]) line([[a - 4, b], [a + 4, b]], LINEN, 2.4); cel(box(6, -D + 6, W - 12, D - 12, 5), m, { dx: 0, dy: 0, deep: 0.05 }); line(box(13, -D + 13, W - 26, D - 26, 4), GOLD, 3); for (const [k, tone] of [[0.72, light(m, 0.4)], [0.42, dark(m, 0.1)]]) fill(poly([[x, y - (D / 2 - 16) * k], [x + (W / 2 - 16) * k, y], [x, y + (D / 2 - 16) * k], [x - (W / 2 - 16) * k, y]]), tone); },
  plant(p, W) { const { cel, line } = p, x = W / 2, green = '#5fae58'; cel(curve([[x - 15, -24, 1], [x - 11, -2, 1], [x + 11, -2, 1], [x + 15, -24, 1]]), '#cf7a4e', { hi: 0.3 }); cel(box(x - 18, -30, 36, 8, 2), '#d98a5c', { hi: 0.3 }); for (const t of [-2.8, -0.35, -2.35, -0.8, -1.9, -1.25, -1.57]) { const a = Math.cos(t) * 28, b = Math.sin(t) * 46; cel(curve([[x, -28, 1], [x + a * 0.5 - 7, -28 + b * 0.62], [x + a, -30 + b, 1], [x + a * 0.6 + 7, -26 + b * 0.5]]), t < -1.5 ? green : light(green, 0.12), { hi: 0.2, line: 1.4, paint: () => line([[x, -28], [x + a, -30 + b]], light(green, 0.5), 1.2) }); } },
  brazier(p, W) { const { cel, line, fill } = p, x = W / 2, m = '#6a6274'; for (const k of [-1, 0, 1]) { line([[x + k * 9, -26], [x + k * 18, 0]], ink(m), 7); line([[x + k * 9, -26], [x + k * 18, 0]], m, 4.4); } cel(curve([[x - 25, -41, 1], [x - 17, -23], [x + 17, -23], [x + 25, -41, 1]]), m, { hi: 0.35 }); cel(oval(x, -41, 25, 8), dark(m, 0.2)); fill(oval(x, -41, 19, 5), '#ff8a30'); return [{ x, y: -43, kind: 'fire', r: 5, size: 21 }]; },
  'hot-spring'(p, W, D) { const { cel, line } = p, x = W / 2, y = -D / 2, n = Math.round((W + D) / 24), random = seeded(W + D); cel(oval(x, y, W / 2 - 14, D / 2 - 16), '#62c2d4', { dx: 0, dy: 8, deep: 0.25 }); for (const k of [0.45, 0.66, 0.85]) line(oval(x, y + 3, (W / 2 - 18) * k, (D / 2 - 20) * k), '#e6fcff', 2.4, 0.5); for (let i = 0; i < n; i++) { const t = i / n * 6.283, r = 13 + random() * 8; cel(oval(x + Math.cos(t) * (W / 2 - 15), y + Math.sin(t) * (D / 2 - 17), r, r * 0.76), ['#b8aca0', '#c9bfb2', '#a89ea0'][i % 3], { hi: 0.35, dx: -3, dy: -3 }); } return [{ x, y, kind: 'steam' }]; },
  'portal-stone'(p, W) { const { cel, line } = p, x = W / 2, m = '#9aa0b8'; cel(oval(x, -5, 28, 10), dark(m, 0.12), { hi: 0.2 }); cel(curve([[x - 16, -7, 1], [x - 19, -56], [x - 8, -86], [x + 9, -89], [x + 19, -60], [x + 16, -7, 1]]), m, { hi: 0.35, dx: -5 }); for (const r of [[[x - 6, -66], [x + 5, -54], [x - 6, -44]], [[x + 4, -73], [x + 4, -57]], [[x - 5, -34], [x, -27], [x + 6, -34], [x, -41], [x - 5, -34]], [[x - 4, -20], [x + 5, -16]]]) { line(r, '#2a6ab0', 5); line(r, '#a4f0ff', 2.6); } return [{ x, y: -48, kind: 'magic', r: 3.4, colour: '#6fd8ff' }]; },
  wreck(p, W, D, o) {
    const { cel, line, fill, c } = p, m = '#9a7050', spoke = '#7c5638';
    if (/cart|carriage/i.test(o.name ?? '')) {
      cel(poly([[8, -20], [W - 22, -38], [W - 14, -70], [16, -56]]), m, { hi: 0.15, paint: () => { for (let x = 22; x < W; x += 20) line([[x, -74], [x - 4, -16]], dark(m, 0.4), 1.6); } });
      for (const [x, y, r] of [[34, -18, 22], [W - 34, -14, 24]]) { line(oval(x, y, r * 0.86, r), ink(m), 9); line(oval(x, y, r * 0.86, r), spoke, 5.6); for (let i = 0; i < 3; i++) { const t = i * 1.05 + 0.3; line([[x - Math.cos(t) * r * 0.8, y - Math.sin(t) * r], [x + Math.cos(t) * r * 0.8, y + Math.sin(t) * r]], spoke, 4); } }
      cel(poly([[W - 24, -36], [W + 8, -52], [W + 10, -46], [W - 22, -28]]), m); return;
    }
    c.save(); c.scale(W / 192, Math.min(1.5, Math.max(0.8, D / 130)));
    line([[84, -60], [100, -150]], ink(m), 11); line([[84, -60], [100, -150]], m, 7.4); cel(curve([[98, -142, 1], [134, -122], [128, -92], [112, -84, 1], [92, -82]]), LINEN, { hi: 0.2, dx: -5, paint: () => line([[104, -120], [130, -112]], dark(LINEN, 0.4), 1.6) });
    cel(curve([[4, -66, 1], [30, -58], [100, -52], [160, -62], [190, -88, 1], [182, -46], [150, -12], [92, -2], [36, -10], [12, -34]]), m, { hi: 0.12, dx: -4, dy: -6, paint: () => { for (let i = 0; i < 4; i++) line([[0, -56 + i * 14], [96, -44 + i * 14], [190, -74 + i * 17]], dark(m, 0.42), 1.9); fill(curve([[54, -36], [72, -44], [90, -34], [84, -14], [62, -12]]), '#33212c'); fill(oval(140, -10, 34, 8), '#7f9a58', 0.8); } });
    for (const x of [28, 118, 150]) line([[x, -58], [x + 4, -76]], ink(m), 6); c.restore();
  },
};
export const OBJECT_TYPES = Object.keys(THINGS);

const HOUSES = [
  { wall: 'stone', m: '#d9d2c4', roof: '#5f7fb4', shape: 'gable', door: '#8c5232', steeple: 1, glass: ['#ff9ab0', '#ffd878', '#7fd0f0'] },
  { wall: 'brick', m: '#d08a68', roof: '#7f6aa4', shape: 'side', door: '#3f7f6a', trim: LINEN, tall: 1, chimney: 1 },
  { wall: 'timber', m: '#f6e6c4', roof: '#d8703f', shape: 'side', door: '#7a4a30', dormers: 1, chimney: 1, sign: 1 },
  { wall: 'timber', m: '#f2e4d0', roof: '#5a9468', shape: 'gable', door: '#a8443c', banner: '#c8463f' },
  { wall: 'stone', m: '#b9b0ac', roof: '#6b6878', shape: 'side', door: '#7a4a30', chimney: 2, forge: 1 },
  { wall: 'plank', m: '#f3cf80', roof: '#3f9a96', shape: 'side', door: '#c8574a', awning: '#e8604c' },
  { wall: 'plaster', m: '#f6f2ea', roof: '#4a9cc4', shape: 'hip', door: '#4a78a8', round: 1, steam: 1 },
  { wall: 'plaster', m: '#f8e8cc', roof: '#e2b75c', shape: 'side', door: '#4f8a50', thatch: 1, chimney: 1, roses: 1 },
  { wall: 'plank', m: '#f0b4ae', roof: '#a8506a', shape: 'gable', door: '#f6ead2', trim: LINEN, heart: 1 },
  { wall: 'timber', m: '#e4ecd4', roof: '#c4584c', shape: 'side', door: '#5a6ea8', turret: 1, chimney: 1 },
];

/** Rows of tiles or straw inside `area`, which spans x to x+w and y to y+h. */
function roofing(p, area, x, y, w, h, m, { thatch, shade = 0, slant = 0 } = {}) {
  const base = shade ? dark(m, shade) : m, random = seeded(Math.round(w + h)), tall = 13;
  p.cel(area, base, { dx: 0, dy: 0, deep: 0, line: 2, paint: () => {
    if (thatch) {
      for (let i = 0; i < w * h / 42; i++) { const a = x + random() * w, b = y + random() * h; p.line([[a, b], [a + (random() - 0.5) * 3, b + 13]], random() < 0.5 ? light(base, 0.4) : dark(base, 0.3), 1.7, 0.6); }
      for (const t of [0.34, 0.68]) p.line([[x, y + h * t], [x + w, y + h * t]], dark(base, 0.42), 2.4, 0.55);
      p.fill(box(x, y + h - 12, w, 16), dark(base, 0.3), 0.55);
      return;
    }
    for (let b = y + h + tall, row = 0; b > y - tall; b -= tall, row++) for (let a = x - 20 + (row % 2) * 9; a < x + w + 20; a += 18) {
      const k = random();
      p.fill(curve([[a, b - tall - 3, 1], [a + 18, b - tall - 3, 1], [a + 18 + slant, b - 4], [a + 9 + slant, b], [a + slant, b - 4]]), k < 0.2 ? light(base, 0.2) : k < 0.4 ? dark(base, 0.13) : k < 0.5 ? mix(base, '#ffd0a0', 0.2) : base);
      p.line([[a, b - tall], [a + slant, b - 4], [a + 9 + slant, b], [a + 18 + slant, b - 4]], dark(base, 0.46), 1.3, 0.75);
    }
    p.fill(box(x, y - 4, w, h * 0.3), '#fff2c8', 0.16);
  } });
}

/** Ten kinds of house, from the south wall up. The roof covers the ground behind the wall and reaches a little above it. */
function paintHouse(p, W, D, o) {
  const { cel, line, fill } = p, seed = number(o), s = HOUSES[(o.style ?? seed) % 10], random = seeded(seed + 1), lights = [];
  const H = 112 + (s.tall ? 14 : 0), top = D + 52, x = 7, w = W - 14, beam = '#7c5038', stone = '#b0a8a4', green = '#5fa84a', trim = s.trim ?? '#8a5a3a';
  const doorX = o.door && o.door.y >= o.y + o.h ? (o.door.x - o.x + 0.5) * 64 : W / 2;
  const timber = (pts, wide = 6) => { line(pts, ink(beam), wide + 3); line(pts, beam, wide); };
  const smoke = (a, b) => lights.push({ x: a, y: b, kind: s.steam ? 'steam' : 'smoke' });
  const chimney = (a, b, h) => { cel(box(a - 12, b - h, 24, h + 8, 2), stone, { dx: -5, paint: () => bricks(p, a - 12, b - h, 24, h + 8, stone, 8) }); cel(box(a - 15, b - h - 7, 30, 9, 2), dark(stone, 0.12)); smoke(a, b - h - 8); };

  cel(box(x, -H, w, H - 1, 2), s.m, { dx: -5, dy: 0, deep: 0.16, line: 2, paint: () => {
    if (s.wall === 'brick') bricks(p, x, -H, w, H, s.m, 9);
    if (s.wall === 'stone') bricks(p, x, -H, w, H, s.m, 14);
    if (s.wall === 'plank') for (let b = -H + 12; b < 0; b += 12) line([[x, b], [x + w, b]], dark(s.m, 0.3), 1.5, 0.7);
    if (s.wall === 'plaster') for (let i = 0; i < 8; i++) { const a = x + random() * w, b = -random() * H; line([[a, b], [a + 12, b], [a + 12, b + 6]], dark(s.m, 0.24), 1.3, 0.5); }
    if (s.wall === 'timber') { const n = Math.max(3, Math.round(w / 62)), step = (w - 6) / n; for (let i = 0; i <= n; i++) { const a = x + 3 + i * step; timber([[a, -H], [a, 0]]); if (i === 0 || i === n - 1) timber([[a, -10], [a + step, -44]]); } timber([[x, -48], [x + w, -48]]); timber([[x, -H + 6], [x + w, -H + 6]]); }
    if (s.wall !== 'stone' && s.wall !== 'brick') { bricks(p, x, -15, w, 20, stone, 9); line([[x, -16], [x + w, -16]], dark(stone, 0.5), 1.6); }
    fill(box(x, -H, w, 21), '#4a2050', 0.24);
  } });

  const windowAt = (a, b, ww = 27, hh = 32) => {
    if (s.round) { cel(oval(a, b, 16), trim, { line: 1.5 }); fill(oval(a, b, 12), '#8fd4ec'); fill(poly([[a - 10, b + 4], [a + 2, b - 12], [a + 8, b - 10], [a - 5, b + 10]]), '#ffffff', 0.55); line([[a, b - 12], [a, b + 12]], trim, 2.6); line([[a - 12, b], [a + 12, b]], trim, 2.6); lights.push({ x: a, y: b, kind: 'window', w: 11, h: 11 }); return; }
    if (s.glass) { cel(curve([[a - 10, b + 21, 1], [a - 10, b - 12], [a, b - 26], [a + 10, b - 12], [a + 10, b + 21, 1]]), s.glass[0], { line: 2.6, dx: 0, dy: 0, paint: () => { fill(box(a - 12, b - 6, 24, 11), s.glass[1]); fill(box(a - 12, b + 5, 24, 18), s.glass[2]); line([[a, b - 28], [a, b + 22]], ink(stone), 1.6); for (const q of [-6, 5]) line([[a - 12, b + q], [a + 12, b + q]], ink(stone), 1.6); } }); lights.push({ x: a, y: b, kind: 'window', w: 9, h: 21 }); return; }
    cel(box(a - ww / 2 - 4, b - hh / 2 - 4, ww + 8, hh + 8, 2), trim, { line: 1.5 }); fill(box(a - ww / 2, b - hh / 2, ww, hh), '#8fd4ec'); fill(poly([[a - ww / 2, b + 6], [a + 1, b - hh / 2], [a + 8, b - hh / 2], [a - ww / 2, b + hh / 2]]), '#ffffff', 0.5); line([[a, b - hh / 2], [a, b + hh / 2]], trim, 2.8); line([[a - ww / 2, b], [a + ww / 2, b]], trim, 2.8);
    lights.push({ x: a, y: b, kind: 'window', w: ww / 2 - 1, h: hh / 2 - 1 });
    cel(box(a - ww / 2 - 5, b + hh / 2 + 3, ww + 10, 8, 2), '#a8683c', { line: 1.2 });
    for (let q = 0; q <= ww; q += 7) { fill(oval(a - ww / 2 + q, b + hh / 2 + 2, 4.6, 3.8), green); fill(oval(a - ww / 2 + q + 1, b + hh / 2 - 0.4, 2.7), PETALS[(seed + q) % 6]); }
  };
  const roundWindow = (a, b, r) => { cel(oval(a, b, r + 3), stone, { line: 1.6 }); for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283; fill(poly([[a, b], [a + Math.cos(t) * r, b + Math.sin(t) * r], [a + Math.cos(t + 1.05) * r, b + Math.sin(t + 1.05) * r]]), s.glass[i % 3]); line([[a, b], [a + Math.cos(t) * r, b + Math.sin(t) * r]], ink(stone), 1.5); } line(oval(a, b, r), ink(stone), 2); lights.push({ x: a, y: b, kind: 'window', w: r * 0.8, h: r * 0.8 }); };
  const doorway = a => {
    cel(box(a - 25, -7, 50, 8, 2), stone, { line: 1.4 }); cel(curve([[a - 20, -4, 1], [a - 20, -58], [a, -72], [a + 20, -58], [a + 20, -4, 1]]), trim, { line: 1.6 });
    cel(curve([[a - 15, -5, 1], [a - 15, -55], [a, -66], [a + 15, -55], [a + 15, -5, 1]]), s.door, { hi: 0.14, paint: () => { for (const q of [-7, 0, 7]) line([[a + q, -66], [a + q, -4]], dark(s.door, 0.4), 1.4, 0.8); if (s.heart) fill(heart(a, -46, 6), '#d8506a'); else { fill(oval(a, -50, 6, 7), '#ffe9a8'); line(oval(a, -50, 6, 7), ink(s.door), 1.4); } } });
    fill(oval(a + 9, -30, 2.7), GOLD); line(oval(a + 9, -30, 2.7), ink(GOLD), 0.9);
  };
  if (s.forge) { const a = doorX < W / 2 ? W - 62 : 62, hole = curve([[a - 34, -4, 1], [a - 34, -48], [a, -66], [a + 34, -48], [a + 34, -4, 1]]); fill(hole, '#33202a'); p.inside(hole, () => { fill(oval(a, -2, 34, 32), '#ff7a28', 0.6); fill(oval(a, 0, 19, 19), '#ffd25a', 0.8); }); line(hole, ink(stone), 3.4); lights.push({ x: a, y: -14, kind: 'fire', r: 3, size: 15 }); }
  for (let a = doorX - 62; a > 32; a -= 62) if (!s.forge || doorX < W / 2) windowAt(a, -61);
  for (let a = doorX + 62; a < W - 30; a += 62) if (!s.forge || doorX >= W / 2) windowAt(a, -61);
  doorway(doorX);

  if (s.shape === 'gable') {
    const rise = 74, back = top - H - rise + 26, eave = -H + 13, ax = W / 2, ay = -H - rise;
    for (const k of [-1, 1]) { const e = k < 0 ? -12 : W + 12; roofing(p, poly([[e, eave], [ax, ay - 6], [ax, ay - 6 - back], [e, eave - back]]), Math.min(e, ax), ay - back - 8, W / 2 + 12, eave - ay + back + 8, s.roof, { shade: k > 0 ? 0.16 : 0, slant: k * -3 }); }
    cel(poly([[x + 1, -H + 4], [ax, ay], [x + w - 1, -H + 4]]), s.m, { dx: -5, dy: 0, deep: 0.16, paint: () => { if (s.wall === 'stone') bricks(p, x, ay, w, rise + 6, s.m, 14); if (s.wall === 'plank') for (let b = ay; b < -H; b += 12) line([[x, b], [x + w, b]], dark(s.m, 0.3), 1.5, 0.7); if (s.wall === 'timber') for (const q of [[[ax, ay], [ax, -H]], [[W * 0.27, -H], [ax, -H - rise * 0.62]], [[W * 0.73, -H], [ax, -H - rise * 0.62]]]) timber(q); } });
    if (s.steeple) roundWindow(ax, -H - 20, 15); else if (!s.banner) windowAt(ax, -H - 14, 20, 20);
    for (const k of [-1, 1]) { const e = k < 0 ? -12 : W + 12, m = s.trim ?? beam; line([[e, eave], [ax, ay - 2]], ink(beam), 13); line([[e, eave], [ax, ay - 2]], m, 9); line([[e, eave - 3], [ax, ay - 5]], light(m, 0.3), 2); }
    if (s.banner) for (const a of [doorX - 38, doorX + 38]) { cel(curve([[a - 11, -H + 14, 1], [a + 11, -H + 14, 1], [a + 11, -36, 1], [a, -44, 1], [a - 11, -36, 1]]), s.banner, { hi: 0.2 }); fill(poly([[a, -H + 28], [a + 6, -H + 37], [a, -H + 48], [a - 6, -H + 37]]), GOLD); }
    if (s.steeple) {
      const a = ax, b = ay - back * 0.55;
      cel(box(a - 23, b - 62, 46, 74, 2), s.m, { dx: -6, paint: () => bricks(p, a - 23, b - 62, 46, 74, s.m, 12) }); fill(curve([[a - 11, b - 6, 1], [a - 11, b - 36], [a, b - 48], [a + 11, b - 36], [a + 11, b - 6, 1]]), '#3a2a48'); cel(curve([[a - 9, b - 14], [a - 5, b - 32], [a + 5, b - 32], [a + 9, b - 14]]), GOLD, { hi: 0.5 });
      roofing(p, poly([[a - 30, b - 56], [a, b - 132], [a + 30, b - 56]]), a - 30, b - 132, 60, 78, s.roof);
      for (const [m, wide] of [[ink(GOLD), 6], [GOLD, 3.4]]) { line([[a, b - 130], [a, b - 152]], m, wide); line([[a - 7, b - 144], [a + 7, b - 144]], m, wide); }
    }
  } else {
    const inset = s.shape === 'hip' ? W * 0.24 : 12, eave = -H + 15, ridge = -top;
    if (s.chimney) chimney(W * (s.turret ? 0.3 : 0.8), ridge + 20, 42);
    if (s.chimney > 1) chimney(W * 0.2, ridge + 20, 56);
    roofing(p, s.thatch ? curve([[-13, eave, 1], [inset - 12, ridge + 10], [inset + 6, ridge], [W - inset - 6, ridge], [W - inset + 12, ridge + 10], [W + 13, eave, 1], [W / 2, eave + 8]]) : poly([[-13, eave], [inset - 8, ridge], [W - inset + 8, ridge], [W + 13, eave]]), -14, ridge, W + 28, eave - ridge + 6, s.roof, { thatch: s.thatch });
    cel(box(inset - 14, ridge - 6, W - inset * 2 + 28, 12, 5), light(s.roof, 0.12), { line: 1.8, hi: 0.2 });
    if (!s.thatch) { line([[-13, eave], [W + 13, eave]], ink(s.roof), 7); line([[-12, eave - 1], [W + 12, eave - 1]], light(s.trim ?? beam, 0.1), 4); }
    if (s.dormers) for (const a of [W * 0.27, W * 0.73]) { const b = -H - 6; cel(box(a - 19, b - 40, 38, 38, 1), s.m, { dx: -4 }); windowAt(a, b - 22, 19, 21); for (const k of [-1, 1]) { line([[a, b - 66], [a + k * 28, b - 36]], ink(s.roof), 13); line([[a, b - 66], [a + k * 28, b - 36]], s.roof, 9); } }
    if (s.steam) { const a = W / 2; smoke(a, ridge - 30); cel(box(a - 26, ridge - 20, 52, 20, 2), s.m, { line: 1.8 }); roofing(p, poly([[a - 36, ridge - 17], [a - 18, ridge - 44], [a + 18, ridge - 44], [a + 36, ridge - 17]]), a - 36, ridge - 44, 72, 28, s.roof); }
    if (s.turret) { const a = W - 38, b = -H + 26; cel(box(a - 29, b - 104, 58, 106, 6), s.m, { dx: -8, line: 2, deep: 0.18 }); windowAt(a, b - 44, 21, 30); roofing(p, curve([[a - 38, b - 92, 1], [a, b - 180, 1], [a + 38, b - 92, 1], [a, b - 84]]), a - 38, b - 180, 76, 96, s.roof); line([[a, b - 178], [a, b - 198]], ink(WOOD), 4); cel(poly([[a, b - 198], [a + 20, b - 191], [a, b - 184]]), GOLD, { line: 1.3 }); }
  }
  if (s.awning) { const n = Math.round(W / 22), step = (W - 8) / n, pts = []; for (let i = 0; i <= n; i++) pts.push([W - 4 - i * step, -H + 38, 1], [W - 4 - (i + 0.5) * step, -H + 47]); cel(curve([[11, -H + 8, 1], [W - 11, -H + 8, 1], ...pts.slice(0, n * 2 + 1)]), s.awning, { dx: 0, dy: -3, paint: () => { for (let i = 0; i < n; i += 2) fill(box(4 + i * step, -H, step, 60), LINEN); } }); }
  if (s.sign) { const a = doorX + 42; line([[a - 14, -H + 24], [a + 18, -H + 24]], ink(COAL), 4.6); cel(box(a - 13, -H + 29, 28, 25, 4), '#e0aa62', { hi: 0.3 }); cel(box(a - 5, -H + 36, 10, 12, 2), GOLD, { line: 1.1 }); line(oval(a + 7, -H + 42, 3, 4), ink(GOLD), 1.6); }
  if (s.roses) for (let i = 0; i < 22; i++) { const a = 9 + random() * 25, b = -8 - random() * 88; fill(oval(a, b, 7.4, 6), i % 2 ? green : '#4d9446'); if (i % 3 === 0) blossom(p, a, b, 4.6, '#f0607c'); }
  for (const a of s.roses ? [W - 14] : [14, W - 14]) { fill(oval(a, -4, 16, 9), ink(green)); fill(oval(a, -5, 14.6, 8), green); fill(oval(a - 3, -7, 8, 4), '#86c65c'); }
  return lights;
}

/** How far an object's painting reaches beyond the ground it covers, in units: [left, above, right, below]. */
export function objectReach({ type, w, h }) {
  const k = w / 2;
  return {
    house: [30, 235, 30, 14], hut: [24, 84, 24, 14], tent: [12, 110, 14, 10], 'tree-big': [48 * k, Math.max(20, 226 * k - h * 64), 48 * k, 14], stall: [14, 90, 14, 8], stage: [8, 90, 8, 8], fireplace: [8, 118, 8, 8], stove: [6, 64, 6, 8], lamp: [6, 84, 6, 8],
    fountain: [6, 50, 6, 14], well: [16, 90, 16, 10], statue: [20, 112 * Math.min(2.35, w) - h * 64, 20, 10], wreck: [16, 170, 24, 14], board: [10, 50, 10, 8], bookcase: [6, 64, 6, 8], shelf: [6, 52, 6, 8], 'portal-stone': [6, 40, 6, 10], wardrobe: [6, 66, 6, 8],
  }[type] ?? [14, 56, 14, 10];
}
/** Things people walk on or bathe in: painted before anybody. */
export const FLAT = new Set(['rug', 'stage', 'hot-spring', 'fishing-spot']);

/** Objects with the same key look the same, so they can share one painting. */
export const objectKey = o => [o.type, o.w, o.h, o.dir ?? 0, o.style, o.stage, o.fruit, ONE_LOOK.has(o.type) ? '' : number(o),
  o.type === 'house' && o.door ? `${o.door.x - o.x},${o.door.y - o.y}` : '', NAMED.has(o.type) ? `${o.id}${o.name}` : '', o.type === 'counter' ? o.x % 3 : ''].join('|');
const NAMED = new Set(['tent', 'hut', 'tree-big', 'stall', 'wreck', 'fireplace']);
const ONE_LOOK = new Set(['stove', 'desk', 'chair', 'bench', 'pew', 'counter', 'bath', 'toilet', 'mirror', 'wardrobe', 'chest', 'stage', 'instrument', 'easel', 'fireplace', 'fountain', 'well', 'lamp', 'sign',
  'board', 'fishing-spot', 'anvil', 'cauldron', 'altar', 'statue', 'dummy', 'fence', 'barrel', 'crate', 'plant', 'brazier', 'hot-spring', 'portal-stone', 'tent', 'hut', 'tree-big', 'wreck']);

/** Paints an object with its south-west corner on (0, 0) and returns its lights. */
export function paintObject(c, o) {
  return (THINGS[o.type] ?? THINGS.crate)(pen(c), (o.w ?? 1) * 64, (o.h ?? 1) * 64, o) ?? [];
}

/* ---------------------------------------------------------------- 6. Icons */

const tool = (kind, scale, x, y) => (p, m, g) => { p.c.save(); p.c.translate(x, y); p.c.rotate(-Math.PI / 4); p.c.scale(scale, scale); paintWeapon(p.c, { kind, colour: m, colour2: g }); p.c.restore(); };
const small = (type, k, y = 14) => p => { p.c.save(); p.c.translate(-32 * k, y); p.c.scale(k, k); THINGS[type](p, 64, 64, { type, x: 0, y: 0, w: 1, h: 1, dir: 0, id: type }); p.c.restore(); };
const drop = curve([[0, -14, 1], [8, 2], [6, 11], [0, 14], [-6, 11], [-8, 2]]);
/** The furniture that looks different when it is turned. */
export const TURNS = new Set(['chair', 'bench', 'pew']);

/** On a square from -16 to 16. */
const ICONS = {
  root(p, m, g) { for (const r of [-0.5, 0, 0.5]) { p.c.save(); p.c.translate(0, -5); p.c.rotate(r); p.cel(curve([[0, 0, 1], [-3, -6], [0, -11, 1], [3, -6]]), g, { line: 1 }); p.c.restore(); } p.cel(curve([[-9, -4], [0, -7], [9, -4], [7, 4], [0, 15, 1], [-7, 4]]), m, { hi: 0.4 }); for (const [x, y] of [[-5, 1], [2, 4], [-2, 8]]) p.line([[x, y], [x + 4, y]], dark(m), 1.2); },
  tuber(p, m, g) { p.cel(curve([[-13, 3], [-9, -7], [1, -9], [12, -5], [13, 4], [5, 10], [-7, 11]]), m, { hi: 0.35 }); for (const [x, y] of [[-6, 0], [2, -3], [6, 3], [-1, 6]]) p.fill(oval(x, y, 1.6, 1.1), g); },
  potion(p, m, g) { p.cel(curve([[-4, -8, 1], [-4, -3], [-10, 4], [-8, 12], [0, 14], [8, 12], [10, 4], [4, -3], [4, -8, 1]]), '#e6f4fa', { hi: 0.5 }); p.cel(curve([[-9, 4], [-8, 11], [0, 13], [8, 11], [9, 4], [4, 2], [-3, 4.6]]), m, { hi: 0.4, line: 0.8 }); p.cel(box(-5, -11, 10, 4, 1.4), g, { line: 1.1 }); p.cel(box(-3, -15, 6, 5, 1.6), WOOD, { line: 1.1 }); p.line([[-6, 3], [-6.6, 8]], '#ffffff', 1.8, 0.8); },
  drink(p, m, g) { const ear = curve([[8, -4], [14, -2], [13, 7], [7, 8]], true); p.line(ear, ink(g), 5); p.line(ear, g, 2.6); p.cel(curve([[-10, -9, 1], [-9, 12], [0, 14], [8, 12], [9, -9, 1]]), g, { hi: 0.3 }); p.cel(oval(-0.5, -9, 9.6, 4), m, { hi: 0.4 }); for (const [x, y] of [[-5, -11], [0, -12.6], [5, -11]]) p.fill(oval(x, y, 3.2), '#fffaf0', 0.95); },
  herb(p, m, g) { p.line([[0, 14], [-1, 2], [1, -7]], ink(m), 3.6); p.line([[0, 14], [-1, 2], [1, -7]], m, 1.8); for (const [x, y, r] of [[-2, 5, -2.3], [1, 1, -0.7], [-1, -3, -2.2], [1, -7, -0.9], [1, -7, -1.57]]) { p.c.save(); p.c.translate(x, y); p.c.rotate(r); p.cel(curve([[0, 0, 1], [6, -4], [12, 0, 1], [6, 4]]), m, { hi: 0.3, line: 1.1, paint: () => p.line([[0, 0], [11, 0]], light(m, 0.6), 0.9) }); p.c.restore(); } p.fill(oval(-4, 12, 3, 1.6), g); },
  leaf(p, m, g) { p.cel(curve([[-11, 12, 1], [-11, -3], [0, -13], [13, -13, 1], [12, 0], [3, 10]]), m, { hi: 0.3, paint: () => { p.line([[-13, 14], [12, -12]], g, 1.8); for (const t of [0.3, 0.5, 0.7]) { const x = -13 + 25 * t, y = 14 - 26 * t; p.line([[x, y], [x + 1, y - 7]], g, 1); p.line([[x, y], [x + 7, y - 1]], g, 1); } } }); },
  food(p, m, g) { for (const x of [-5, 1, 7]) p.line([[x, -7], [x - 2, -10], [x + 1, -14]], '#ffffff', 1.8, 0.85); p.cel(curve([[-14, -1, 1], [-10, 9], [-4, 13], [4, 13], [10, 9], [14, -1, 1]]), g, { hi: 0.3 }); p.cel(oval(0, -1, 14, 5), light(g, 0.4)); p.cel(oval(0, -1.4, 11, 3.6), m, { hi: 0.4, line: 0.9 }); p.fill(oval(-4, -2.4, 2.4, 1.6), '#ff8a4a'); p.fill(oval(4, -1, 2.4, 1.6), '#8fd05a'); },
  bread(p, m, g) { p.c.save(); p.c.rotate(-0.4); p.cel(curve([[-14, 2], [-10, -7], [0, -9], [10, -7], [14, 2], [8, 8], [-8, 8]]), m, { hi: 0.35 }); for (const x of [-7, 0, 7]) p.line([[x - 2, -7], [x + 2, 1]], light(g, 0.4), 3); p.c.restore(); },
  meat(p, m, g) { p.line([[4, 4], [12, 12]], ink(LINEN), 7); p.line([[4, 4], [12, 12]], LINEN, 4.4); for (const [x, y] of [[13, 10], [10, 13.4]]) p.cel(oval(x, y, 2.9), LINEN, { line: 1 }); p.cel(curve([[-13, -6], [-6, -14], [5, -11], [9, 0], [4, 8], [-6, 8], [-13, 2]]), m, { hi: 0.35 }); p.fill(oval(-5, -5, 5, 4), g, 0.5); },
  fish(p, m, g) { p.c.save(); p.c.rotate(-0.3); p.cel(poly([[7, 0], [15, -8], [14, 0], [15, 8]]), g); p.cel(curve([[-14, 0], [-7, -8], [3, -7], [10, 0], [3, 7], [-7, 8]]), m, { hi: 0.4, paint: () => { p.fill(oval(-2, 7, 14, 4), light(g, 0.5)); for (const x of [-2, 2, 6]) p.line([[x, -5], [x + 2, 0], [x, 5]], dark(m), 1); } }); p.fill(oval(-9, -2, 1.9), '#ffffff'); p.fill(oval(-9.3, -2, 1), '#241424'); p.c.restore(); },
  fruit(p, m, g) { p.cel(curve([[0, -5], [-7, -8], [-13, -1], [-10, 9], [-3, 13], [0, 11.6], [3, 13], [10, 9], [13, -1], [7, -8]]), m, { hi: 0.45, dx: -2.6 }); p.line([[0, -5], [1, -13]], '#7a4a30', 2.4); p.cel(curve([[1, -9, 1], [6, -15], [13, -13, 1], [8, -8]]), g, { line: 1.1 }); p.fill(oval(-6, -2, 2, 3), '#ffffff', 0.7); },
  sword: tool('sword', 0.66, -8, 8), dagger: tool('dagger', 0.94, -7, 7), greatsword: tool('greatsword', 0.5, -7.6, 7.6), spear: tool('spear', 0.42, -3.6, 3.6), axe: tool('axe', 0.62, -7, 9), mace: tool('mace', 0.64, -7, 7), staff: tool('staff', 0.44, -3, 3),
  bow: tool('bow', 0.56, 0, 0), knuckle: tool('knuckle', 1.3, -4, 4), katar: tool('katar', 0.86, -7, 7), instrument: tool('instrument', 0.62, -5, 5),
  book(p, m, g) { p.c.save(); p.c.translate(-7, 0); p.c.scale(1.15, 1.15); paintWeapon(p.c, { kind: 'book', colour: m, colour2: g }); p.c.restore(); },
  shield(p, m, g) { p.c.save(); p.c.scale(0.76, 0.72); paintShield(p.c, { colour: m, colour2: g }); p.c.restore(); },
  armour(p, m, g) { p.cel(curve(both([[-4, -13, 1], [-13, -10], [-14, -2, 1], [-9, -2], [-8, 11], [0, 14]])), m, { hi: 0.55, paint: () => { p.line([[0, -12], [0, 14]], dark(m, 0.4), 1.3); p.line([[-9, 1], [0, 4], [9, 1]], g, 2); } }); p.line([[-4, -13], [0, -8], [4, -13]], ink(m), 2.4); },
  robe(p, m, g) { p.cel(curve(both([[-3, -14, 1], [-8, -11], [-15, 2, 1], [-10, 5, 1], [-7, 0], [-10, 14, 1]])), m, { hi: 0.25, paint: () => { p.line([[0, -14], [0, 15]], g, 3); p.line([[-12, 12.4], [12, 12.4]], g, 2.6); p.line([[-8, 0], [8, 0]], g, 2.4); } }); },
  cloak(p, m, g) { p.cel(curve(both([[-4, -13], [-9, -6], [-13, 13, 1], [-5, 11]])), m, { hi: 0.25, paint: () => { for (const x of [-5, 0, 5]) p.line([[x * 0.6, -8], [x * 1.4, 13]], dark(m, 0.4), 1.2); } }); p.cel(oval(0, -11, 6, 4), dark(m, 0.1)); p.cel(oval(0, -8, 2.6), g, { line: 1.1 }); },
  shoes(p, m, g) { for (const [x, y] of [[4, -3], [-4, 2]]) p.cel(curve([[x + 1, y - 11, 1], [x + 8, y - 11, 1], [x + 8, y + 7, 1], [x - 9, y + 7, 1], [x - 9, y + 2], [x, y]]), m, { hi: 0.3, paint: () => { p.fill(box(x - 10, y + 4.6, 20, 4), dark(m, 0.4)); p.fill(box(x, y - 12, 10, 4), g); } }); },
  boot(p, m, g) { p.cel(curve([[-3, -14, 1], [8, -14, 1], [8, 12, 1], [-12, 12, 1], [-12, 5], [-2, 2]]), m, { hi: 0.3, paint: () => { p.fill(box(-14, 9, 26, 5), dark(m, 0.42)); p.fill(box(-5, -15, 15, 5), g); } }); },
  hat(p, m, g) { p.cel(oval(0, 6, 15, 5.6), m, { hi: 0.2 }); p.cel(curve([[-8.6, 6, 1], [-7, -7], [0, -10], [7, -7], [8.6, 6, 1], [0, 8]]), m, { hi: 0.3, paint: () => p.line([[-10, 3.4], [0, 5.4], [10, 3.4]], g, 4) }); },
  helm(p, m, g) { p.cel(curve([[-3, -12], [2, -16], [12, -12], [14, 0, 1], [7, -5]]), g); p.cel(curve([[-11, 11, 1], [-12, -3], [0, -12], [12, -3], [11, 11, 1], [5, 11, 1], [5, 1, 1], [-5, 1, 1], [-5, 11, 1]]), m, { hi: 0.55 }); p.line([[0, -11], [0, 6]], ink(m), 4.4); p.line([[0, -11], [0, 6]], m, 2.4); },
  ring(p, m, g) { p.line(oval(0, 4, 9, 8.6), ink(m), 6.4); p.line(oval(0, 4, 9, 8.6), m, 4); p.line([[-8, 1], [-6, -2], [-3, -4]], '#ffffff', 1.5, 0.9); p.cel(poly([[-6, -9], [-3, -13], [3, -13], [6, -9], [0, -3]]), g, { hi: 0.6 }); },
  charm(p, m, g) { const cord = [[-8, -15], [-6, -4], [0, 0], [6, -4], [8, -15]]; p.line(cord, ink(GOLD), 3); p.line(cord, GOLD, 1.6); p.cel(oval(0, 6, 8), m, { hi: 0.4 }); p.cel(oval(0, 6, 4), g, { hi: 0.6, line: 1 }); },
  card(p, m, g) { p.c.save(); p.c.rotate(0.12); p.cel(box(-10, -14, 20, 28, 2.4), '#fff7e2'); p.cel(box(-7.4, -11.4, 14.8, 16, 1.4), m, { hi: 0.25, line: 1 }); p.cel(oval(0, -3, 4.8), g, { line: 1 }); for (const x of [-1.8, 1.8]) p.fill(oval(x, -3.6, 0.9), '#241424'); p.line([[-6, 8], [6, 8]], '#a89aa0', 1.4); p.line([[-6, 11], [3, 11]], '#a89aa0', 1.4); p.c.restore(); },
  gem(p, m, g) { p.cel(poly([[-13, -3], [-7, -11], [7, -11], [13, -3], [0, 13]]), m, { dx: -4, dy: -2, hi: 0.3 }); p.line([[-13, -3], [13, -3]], light(m, 0.7), 1.4); p.line(poly([[-5, -3], [0, 12], [5, -3], [0, -11]]), light(m, 0.6), 1.2, 0.8); p.fill(poly([[-9, -4], [-6, -9], [-3, -9], [-5, -4]]), light(g, 0.7), 0.85); },
  ore(p, m, g) { p.cel(poly([[-14, 8], [-12, -3], [-4, -11], [6, -10], [13, -2], [13, 8], [4, 12], [-8, 12]]), m, { hi: 0.3, dx: -4, dy: -3 }); for (const [x, y, r] of [[-5, -2, 3.6], [5, 2, 4.4], [-2, 7, 2.8]]) p.cel(poly([[x - r, y], [x, y - r], [x + r, y], [x, y + r]]), g, { line: 0.9, hi: 0.6 }); },
  flower(p, m, g) { p.line([[0, 15], [-1, 2]], ink('#5fa84a'), 4); p.line([[0, 15], [-1, 2]], '#5fa84a', 2); p.cel(curve([[0, 11, 1], [7, 5], [12, 8, 1], [6, 12]]), '#6fb850', { line: 1 }); for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283; p.cel(oval(-1 + Math.cos(t) * 6.6, -4 + Math.sin(t) * 6.6, 4.8), m, { hi: 0.35, line: 1.1 }); } p.cel(oval(-1, -4, 4.2), g, { line: 1 }); },
  scroll(p, m, g) { p.cel(box(-9, -11, 18, 22, 1), '#fbf0d2', { paint: () => { for (const y of [-6, -2, 2]) p.line([[-6, y], [6, y]], m, 1.5); p.fill(oval(3, 6, 2.6), g); } }); for (const y of [-11, 11]) p.cel(box(-12, y - 3, 24, 6, 3), '#e9d09a', { hi: 0.4, line: 1.2 }); },
  key(p, m) { p.c.save(); p.c.rotate(-0.78); for (const [w, k] of [[6, ink(m)], [3.4, m]]) { p.line(oval(-8, 0, 5.4), k, w); for (const s of [[[-2, 0], [14, 0]], [[13, 0], [13, 6]], [[8, 0], [8, 5]]]) p.line(s, k, w); } p.c.restore(); },
  letter(p, m, g) { p.cel(box(-14, -9, 28, 19, 2), m, { hi: 0.3 }); p.line([[-13, -8, 1], [0, 3, 1], [13, -8, 1]], ink(m), 1.6); p.cel(oval(0, 3, 4), g, { line: 1.1 }); },
  seed(p, m, g) { for (const [x, y, r] of [[-6, 4, -0.5], [6, 5, 0.6], [0, -6, 0.1]]) { p.c.save(); p.c.translate(x, y); p.c.rotate(r); p.cel(curve([[0, -8, 1], [5, 0], [0, 7], [-5, 0]]), m, { hi: 0.4, line: 1.2 }); p.line([[0, -4], [0, 3]], g, 1.3); p.c.restore(); } },
  feather(p, m, g) { p.cel(curve([[-9, 10], [-9, -1], [-1, -11], [11, -14, 1], [10, -2], [2, 7]]), m, { hi: 0.4, paint: () => { for (const t of [0.25, 0.45, 0.65]) p.line([[-9 + 20 * t, 10 - 24 * t], [-7 + 20 * t, 19 - 24 * t]], dark(m), 1); } }); p.line([[-13, 15], [9, -12]], ink(g), 2.6); p.line([[-13, 15], [9, -12]], light(g, 0.3), 1.2); },
  bone(p, m) { p.c.save(); p.c.rotate(-0.78); p.line([[-8, 0], [8, 0]], ink(m), 8); for (const k of [-1, 1]) for (const q of [-1, 1]) p.cel(oval(k * 10, q * 3.2, 4), m, { hi: 0.4 }); p.line([[-9, 0], [9, 0]], m, 5.4); p.c.restore(); },
  skull(p, m, g) { p.cel(curve([[-12, -3], [-8, -12], [0, -14], [8, -12], [12, -3], [8, 5], [6, 12, 1], [-6, 12, 1], [-8, 5]]), m, { hi: 0.4 }); for (const k of [-1, 1]) { p.fill(oval(k * 5, -2, 3.6, 4), '#2d1a2c'); p.fill(oval(k * 5, -2, 1.4), g); } p.fill(poly([[-1.6, 5], [0, 2], [1.6, 5]]), '#2d1a2c'); for (const x of [-3, 0, 3]) p.line([[x, 8], [x, 12]], ink(m), 1.2); },
  shell(p, m, g) { p.cel(curve([[-4, 11, 1], [-14, 0], [-9, -9], [0, -12], [9, -9], [14, 0], [4, 11, 1]]), m, { hi: 0.4, paint: () => { for (const x of [-9, -4, 0, 4, 9]) p.line([[x * 0.3, 11], [x * 1.3, -11]], g, 1.5); } }); },
  cloth(p, m, g) { p.cel(curve([[-13, -7], [-4, -10], [4, -7], [13, -10], [12, 8], [3, 11], [-5, 8], [-13, 11]]), m, { hi: 0.25, paint: () => { p.line([[-14, 6], [-5, 3], [4, 6], [14, 3]], g, 2.4); p.line([[-2, -10], [-3, 8]], dark(m), 1.2); } }); },
  wood(p, m) { for (const [x, y] of [[-3, 4], [4, -4]]) { p.line([[x - 8, y + 4], [x + 7, y - 4]], ink(m), 12); p.line([[x - 8, y + 4], [x + 7, y - 4]], m, 9); p.cel(oval(x - 9, y + 4.6, 4.6, 5), light(m, 0.5), { line: 1.1 }); p.line(oval(x - 9, y + 4.6, 2, 2.4), dark(m), 1); } },
  coin(p, m) { for (const y of [8, 3]) p.cel(oval(2, y, 11, 5.4), dark(m, 0.1)); p.cel(oval(-1, -4, 11), m, { hi: 0.5 }); p.line(oval(-1, -4, 7.4), dark(m, 0.3), 1.4); p.fill(poly([[-1, -9], [2.4, -4], [-1, 1], [-4.4, -4]]), dark(m, 0.35)); },
  gift(p, m, g) { p.cel(box(-11, -3, 22, 16, 2), m, { hi: 0.2 }); p.cel(box(-13, -7, 26, 7, 2), light(m, 0.15)); p.fill(box(-2.6, -7, 5.2, 20), g); for (const k of [-1, 1]) p.cel(curve([[0, -7], [k * 9, -15], [k * 10, -7]]), g, { line: 1.2 }); },
  bed(p, m) { p.cel(box(-15, -10, 5, 21, 1.6), WOOD); p.cel(box(11, -3, 4, 14, 1.4), WOOD); p.cel(box(-11, -1, 23, 9, 2), LINEN); p.cel(curve([[-3, -3], [12, -3, 1], [12, 8, 1], [-4, 8, 1]]), m, { hi: 0.25 }); p.cel(box(-11, -5, 9, 6, 2.4), '#ffffff', { line: 1.1 }); },
  table(p, m) { const j = joiner(p); p.c.save(); p.c.scale(0.45, 0.45); j.legs(-28, 28, 56, 26, m); j.block(-32, 6, 64, 8, 30, m); j.mug(8, -10); p.c.restore(); },
  chair: small('chair', 0.46), lamp: small('lamp', 0.225, 14.6), plant: small('plant', 0.38), stove: small('stove', 0.27),
  rug(p, m, g) { p.cel(poly([[-14, 9], [-9, -9], [14, -9], [9, 9]]), m, { dx: 0, dy: 0, deep: 0 }); p.line(poly([[-11, 7], [-7, -7], [11, -7], [7, 7]]), g, 1.8); p.fill(poly([[0, -4], [5, 0], [0, 4], [-5, 0]]), g); },
  bath(p, m) { p.cel(box(-14, -3, 28, 13, 6), '#f8f5ee', { hi: 0.4 }); p.cel(oval(0, -3, 14, 5), '#ffffff'); p.cel(oval(0, -3, 11, 3), m, { line: 1 }); for (const [x, y, r] of [[-5, -7, 3.4], [1, -9, 2.8], [6, -6, 2.4]]) p.cel(oval(x, y, r), '#ffffff', { line: 0.8 }); },
  star(p, m) { const s = []; for (let i = 0; i < 10; i++) { const t = i / 10 * 6.283 - 1.57, r = i % 2 ? 6 : 14.6; s.push([Math.cos(t) * r, Math.sin(t) * r + 1, 1]); } p.cel(curve(s), m, { hi: 0.5 }); },
  flame(p, m, g) { p.cel(curve([[0, 14], [-10, 8], [-10, -2], [-5, -6], [-4, -1, 1], [-1, -15, 1], [6, -7], [11, 3], [8, 11]]), m, { hi: 0.2 }); p.cel(curve([[0, 13], [-5, 8], [-3, 1], [1, -4, 1], [5, 4], [4, 10]]), g, { line: 0, hi: 0.4 }); },
  ice(p, m) { for (const [w, k] of [[5, ink(m)], [2.8, m]]) for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3 + Math.PI / 2, x = Math.cos(t), y = Math.sin(t); p.line([[0, 0], [x * 13, y * 13]], k, w); for (const r of [-0.6, 0.6]) p.line([[x * 6.4, y * 6.4], [x * 6.4 + Math.cos(t + r) * 5, y * 6.4 + Math.sin(t + r) * 5]], k, w); } p.cel(oval(0, 0, 3), light(m, 0.6), { line: 0.8 }); },
  bolt(p, m) { p.cel(poly([[3, -15], [-9, 2], [-1, 2], [-4, 15], [10, -4], [1, -4]]), m, { hi: 0.5, dx: -1.6, dy: -1.4 }); },
  heart(p, m) { p.cel(heart(0, 0, 13), m, { hi: 0.35 }); p.fill(oval(-6, -6, 2.6, 2), '#ffffff', 0.8); },
  hand(p, m, g) { p.cel(curve([[-7, 14, 1], [-8, 3], [-13, -1], [-10, -5], [-6, -1], [-7, -11], [-3.6, -11], [-3, -3], [-2, -14], [1.6, -14], [2, -3], [4, -12], [7.4, -11], [7, -1], [10, -7], [12.6, -5], [8, 7], [7, 14, 1]]), m, { hi: 0.3 }); p.fill(box(-8, 10, 16, 5), g); },
  fist(p, m, g) { p.cel(curve([[-10, -6], [-3, -11], [8, -10], [12, -2], [10, 7], [5, 13, 1], [-6, 13, 1], [-11, 4]]), m, { hi: 0.3 }); for (const x of [-5, 0.4, 5.6]) p.line([[x, -9], [x, -1]], dark(m, 0.45), 1.6); p.line([[-8, 2], [4, 1]], dark(m, 0.45), 1.6); p.fill(box(-7, 9.4, 13, 5), g); },
  eye(p, m) { p.cel(curve([[-15, 0, 1], [-7, -8], [7, -8], [15, 0, 1], [7, 8], [-7, 8]]), '#fff8ee'); p.cel(oval(0, 0, 6.6), m, { hi: 0.4 }); p.fill(oval(0, 0, 3), '#1d0f1a'); p.fill(oval(-2, -2.4, 1.7), '#ffffff'); },
  arrow(p, m, g) { p.line([[-12, 12], [9, -9]], ink(WOOD), 4.6); p.line([[-12, 12], [9, -9]], WOOD, 2.6); p.cel(poly([[14, -14], [11, -3], [3, -11]]), m, { hi: 0.4 }); for (const k of [0, 4]) for (const s of [[[-12, 12], [-15, 7], [-11, 4], [-8, 8]], [[-12, 12], [-7, 15], [-4, 11], [-8, 8]]]) p.cel(poly(s.map(([x, y]) => [x + k, y - k])), g, { line: 1 }); },
  cross(p, m, g) { p.cel(poly([[-4, -14], [4, -14], [4, -5], [12, -5], [12, 3], [4, 3], [4, 14], [-4, 14], [-4, 3], [-12, 3], [-12, -5], [-4, -5]]), m, { hi: 0.4 }); p.fill(oval(0, -1, 2.6), g); },
  sun(p, m, g) { for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283, at = (r, d) => [Math.cos(t + r) * d, Math.sin(t + r) * d]; p.cel(poly([at(-0.24, 8), at(0, 15), at(0.24, 8)]), g, { line: 1 }); } p.cel(oval(0, 0, 8.4), m, { hi: 0.5 }); },
  moon(p, m, g) { p.cel(curve([[4, -14, 1], [-9, -9], [-12, 2], [-5, 12], [7, 13], [13, 7, 1], [2, 5], [-2, -4]]), m, { hi: 0.4 }); for (const [x, y, r] of [[8, -6, 3], [12, 1, 1.8]]) { p.fill(poly([[x, y - r], [x + r * 0.35, y], [x, y + r], [x - r * 0.35, y]]), g); p.fill(poly([[x - r, y], [x, y - r * 0.35], [x + r, y], [x, y + r * 0.35]]), g); } },
  wave(p, m) { p.cel(curve([[-15, 9, 1], [-11, -6], [0, -12], [10, -8], [12, 0], [6, 3], [5, -3], [0, -3], [-1, 5], [6, 9], [15, 8, 1], [14, 13, 1], [-15, 13, 1]]), m, { hi: 0.3 }); p.line([[-10, -3], [-2, -10], [7, -8]], '#ffffff', 1.9, 0.85); },
  wind(p, m) { for (const [w, k] of [[5.4, ink(m)], [3, m]]) for (const s of [[[-14, -4], [4, -4], [9, -8], [5, -12], [1, -9]], [[-11, 2], [10, 2], [14, 6], [10, 10], [6, 8]], [[-14, 8], [-2, 8], [1, 11], [-2, 13]]]) p.line(s, k, w); },
  wing(p, m) { for (let i = 3; i >= 0; i--) { p.c.save(); p.c.translate(-9, 6); p.c.rotate(-1.1 + i * 0.36); p.cel(curve([[0, -3], [14, -4.4], [23 - i * 3, 0], [14, 3.4], [0, 3]]), i % 2 ? dark(m, 0.08) : m, { hi: 0.3, line: 1.1 }); p.c.restore(); } p.cel(oval(-8, 5, 5), m, { line: 1.2, hi: 0.4 }); },
  shieldglow(p, m, g) { p.fill(oval(0, 0, 16), light(m, 0.3), 0.28); p.fill(oval(0, 0, 13), light(m, 0.4), 0.3); ICONS.shield(p, m, g); },
  poison(p, m, g) { p.cel(curve([[0, -15, 1], [9, 0], [8, 10], [0, 14], [-8, 10], [-9, 0]]), m, { hi: 0.4 }); for (const x of [-2.6, 3.2]) p.fill(oval(x, 3, 2.4, 2.8), '#2d1a2c'); for (const x of [-1.6, 0.4, 2.4]) p.line([[x, 8], [x, 10.6]], '#2d1a2c', 1.3); p.cel(oval(11, -8, 3), g, { line: 1, hi: 0.5 }); },
  music(p, m) { const s = [[-6, 8, 1], [-6, -10, 1], [9, -13, 1], [9, 5, 1]]; p.line(s, ink(m), 5); p.line(s, m, 2.8); p.line([[-6, -8], [9, -11]], m, 5); for (const [x, y] of [[-9, 9], [6, 6]]) p.cel(oval(x, y, 5, 4, -0.3), m, { hi: 0.4 }); },
};
export const ICON_NAMES = Object.keys(ICONS);

/** Paints an icon around (0, 0) on 32 units. */
export function paintIcon(c, { shape, colour, colour2 } = {}) {
  (ICONS[shape] ?? ICONS.gem)(pen(c), colour ?? STEEL, colour2 ?? (colour ? light(colour, 0.4) : GOLD));
}

/** The small signs above heads, on 32 units: emotes and states. */
const SIGNS = {
  heart: p => ICONS.heart(p, '#ff5f80'),
  broken(p) { ICONS.heart(p, '#9a8fa8'); p.line([[1, -7, 1], [-3, -1, 1], [3, 3, 1], [-1, 12, 1]], '#ffffff', 2.6); },
  laugh(p) { p.cel(oval(0, 0, 13), '#ffd84f', { hi: 0.4 }); for (const k of [-1, 1]) p.line([[k * 8, -2], [k * 5, -5], [k * 2, -2]], '#5a3020', 2); p.fill(curve([[-7, 2, 1], [0, 3], [7, 2, 1], [0, 10]]), '#a03040'); },
  anger(p) { for (const r of [0, 1.571, 3.142, 4.712]) { p.c.save(); p.c.rotate(r); for (const [m, w] of [[ink('#ff4a3c'), 7], ['#ff4a3c', 4]]) p.line([[4, 13], [4, 5], [13, 4]], m, w); p.c.restore(); } },
  sweat: p => p.cel(drop, '#7fd0ff', { hi: 0.6 }), music: p => ICONS.music(p, '#a070f0'), question: p => letter(p, '?', '#7fc4ff'), exclaim: p => letter(p, '!', '#ffd23c'),
  sleep(p) { letter(p, 'Z', '#a8c4ff', 24); p.c.save(); p.c.translate(11, -11); p.c.scale(0.55, 0.55); letter(p, 'z', '#d0e0ff', 24); p.c.restore(); },
  food: p => ICONS.meat(p, '#d8743c', '#f0b080'), star: p => ICONS.star(p, '#ffd84f'),
  blush(p) { p.cel(oval(0, 0, 13), '#ffd2b0', { hi: 0.3 }); for (const k of [-1, 1]) { p.line([[k * 7.6, -2], [k * 5, 0], [k * 2.4, -2]], '#5a3020', 1.8); p.fill(oval(k * 8, 4, 3.4, 2.2), '#ff5f78'); } p.line([[-2, 6], [0, 7], [2, 6]], '#5a3020', 1.6); },
  poison: p => ICONS.poison(p, '#8fd04a', '#c8f08a'), burn: p => ICONS.flame(p, '#ff6a2c', '#ffd84f'), freeze: p => ICONS.ice(p, '#9fe4ff'),
  stun(p) { for (const [x, y, r] of [[-9, 3, 0.42], [9, 3, 0.42], [0, -6, 0.5]]) { p.c.save(); p.c.translate(x, y); p.c.scale(r, r); ICONS.star(p, '#ffe04f'); p.c.restore(); } },
  silence(p) { p.cel(oval(0, 0, 13), '#e8e0f4'); for (const k of [-1, 1]) for (const q of [-1, 1]) p.line([[k * 5 - 3, -3 * q], [k * 5 + 3, 3 * q]], '#6a5a86', 3); },
  blind(p) { ICONS.eye(p, '#8a7aa0'); p.line([[-12, 11], [12, -11]], '#d8453c', 4); }, curse: p => ICONS.skull(p, '#c0a0e8', '#ff5a8a'), bleed: p => p.cel(drop, '#e0344a', { hi: 0.4 }), slow: p => ICONS.boot(p, '#7a94c0', '#b8c8e0'), provoke: p => SIGNS.anger(p),
  buff: p => p.cel(poly([[0, -14], [12, -1], [5, -1], [5, 13], [-5, 13], [-5, -1], [-12, -1]]), '#7fe07a', { hi: 0.5 }),
};
function letter({ c }, text, colour, size = 27) {
  c.font = `900 ${size}px "Trebuchet MS", system-ui, sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6;
  c.strokeStyle = ink(colour); c.strokeText(text, 0, 1); c.fillStyle = colour; c.fillText(text, 0, 1);
}
export const SIGN_NAMES = Object.keys(SIGNS);
export const paintSign = (c, name) => (SIGNS[name] ?? SIGNS.buff)(pen(c));
