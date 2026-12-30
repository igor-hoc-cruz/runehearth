/**
 * All the sound of the game, computed here: there are no audio files.
 *
 *   1. Tools    write struck, blown and falling sounds into an array
 *   2. Effects  one recipe per thing that can happen, worked out the first time it is heard
 *   3. Music    ten short pieces of our own, played note by note on six soft instruments
 *   4. Mixer    decides what is worth hearing, how near it is, and which piece belongs to the moment
 *
 * No audio context exists until unlock() is called from a tap or a key.
 */
import { distance, hour } from './state.js';
import { ITEMS } from './data/items.js';
import { MAPS } from './data/maps.js';
import { MONSTERS } from './data/monsters.js';
import { PEOPLE } from './data/people.js';
import { SKILLS } from './data/skills.js';

const RATE = 32000, KEEP = 'runehearth.sound';
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/* ================================================================ 1. Tools */

/** Struck metal, glass or wood: sines that die away, each [ratio, level, seconds]. */
function strike(o, at, level, pitch, partials) {
  for (const [ratio, part, seconds] of partials) {
    const step = 2 * Math.PI * pitch * ratio / RATE, start = Math.floor(at * RATE), end = Math.min(o.length, start + Math.ceil(seconds * 1.6 * RATE));
    for (let i = start; i < end; i++) { const t = (i - start) / RATE; o[i] += level * part * Math.sin((i - start) * step) * Math.exp(-5 * t / seconds) * Math.min(1, t * 700); }
  }
}
/** A tone that slides from one pitch to another while it dies away. */
function drop(o, at, seconds, level, from, to) {
  const start = Math.floor(at * RATE), n = Math.min(o.length - start, Math.floor(seconds * RATE));
  let phase = 0;
  for (let i = 0; i < n; i++) { const t = i / n; phase += 2 * Math.PI * (to + (from - to) * Math.exp(-6 * t)) / RATE; o[start + i] += level * Math.sin(phase) * (1 - t) ** 2 * Math.min(1, i / 60); }
}
/** Filtered noise. `shape(t)` is its loudness over 0 to 1; `q` is how narrow the band is. */
function air(o, at, seconds, level, from, to, q, shape) {
  const start = Math.floor(at * RATE), n = Math.min(o.length - start, Math.floor(seconds * RATE));
  let low = 0, band = 0;
  for (let i = 0; i < n; i++) { const t = i / n, f = 2 * Math.sin(Math.PI * from * (to / from) ** t / RATE); low += f * band; band += f * (Math.random() * 2 - 1 - low - band / q); o[start + i] += level * band * shape(t); }
}
/** A throat: a buzzing tone through a mouth that opens and closes. `rough` makes it a growl. */
function voice(o, at, seconds, level, from, to, { rough = 0, mouth = 900, shape = breath } = {}) {
  const start = Math.floor(at * RATE), n = Math.min(o.length - start, Math.floor(seconds * RATE));
  let phase = 0, low = 0, band = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, wobble = 1 + rough * 0.25 * Math.sin(i / RATE * 2 * Math.PI * 31), f = 2 * Math.sin(Math.PI * mouth * (0.7 + 0.6 * Math.sin(Math.PI * t)) / RATE);
    phase = (phase + (from + (to - from) * t) * wobble / RATE) % 1;
    low += f * band;
    band += f * ((phase * 2 - 1) * 0.8 + (Math.random() - 0.5) * rough - low - band / 2.4);
    o[start + i] += level * (low * 0.7 + band * 0.5) * shape(t);
  }
}
const fall = t => (1 - t) ** 3 * Math.min(1, t * 60);
const breath = t => Math.sin(Math.PI * t) ** 2;
const swell = t => Math.min(1, t * 9) * (1 - t) ** 1.4;

const GLASS = [[1, 1, 0.8], [2.32, 0.3, 0.4], [4.2, 0.1, 0.2]];
const IRON = [[1, 1, 0.24], [1.47, 0.7, 0.2], [2.71, 0.5, 0.13], [4.1, 0.3, 0.08]];
const WOOD = [[1, 1, 0.22], [2.1, 0.5, 0.1], [3.4, 0.3, 0.06]];
const HARP = [[1, 1, 1.1], [2, 0.35, 0.6], [3, 0.12, 0.35]];
const tune = (o, notes, gap, level = 1, partials = HARP) => notes.forEach((f, i) => strike(o, i * gap, level, f, partials));

/** Fills a buffer, brings its peak to 1 and fades the last moments, so nothing clicks. */
function bake(seconds, recipe, ends = true) {
  const buffer = new AudioBuffer({ length: Math.ceil(seconds * RATE), sampleRate: RATE }), o = buffer.getChannelData(0), tail = RATE * 0.04;
  recipe(o);
  let peak = 0;
  for (const v of o) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < o.length; i++) o[i] *= (ends ? Math.min(1, (o.length - 1 - i) / tail) : 1) / (peak || 1);
  return buffer;
}
/** A sound whose end melts into its start, so the loop has no seam. The recipe fills two seconds more than it keeps. */
function bakeLoop(seconds, recipe) {
  const seam = RATE * 2, long = new Float32Array(RATE * (seconds + 2));
  recipe(long);
  return bake(seconds, o => {
    for (let i = 0; i < o.length; i++) o[i] = long[i + seam];
    for (let i = 0; i < seam; i++) { const t = i / seam, at = o.length - seam + i; o[at] = o[at] * Math.sqrt(1 - t) + long[i] * Math.sqrt(t); }
  }, false);
}

/* ================================================================ 2. Effects */

const blow = (weight, edge) => o => { air(o, 0, 0.09, 0.9, 2600, 900, 1.2, fall); drop(o, 0.02, 0.18, weight, 190, 58); if (edge) strike(o, 0.02, edge, 620, IRON); };
const step = (from, to, q, level, knock) => o => { air(o, 0, 0.11, level, from, to, q, swell); if (knock) strike(o, 0, 0.5, knock, WOOD); };
const cry = (seconds, make) => [seconds, 0.17, 0.35, make];

/** name: [seconds, loudness, shortest wait before it plays again, recipe] */
const SOUNDS = {
  // Weapons by how they land.
  'hit-fist': [0.25, 0.3, 0.06, o => { drop(o, 0, 0.16, 1, 210, 70); air(o, 0, 0.06, 0.8, 1500, 500, 1, fall); }],
  'hit-blade': [0.35, 0.28, 0.06, blow(0.7, 0.28)],
  'hit-heavy': [0.4, 0.36, 0.06, blow(1.3, 0.12)],
  'hit-pierce': [0.25, 0.27, 0.06, o => { air(o, 0, 0.05, 1, 4200, 1800, 2, fall); drop(o, 0.02, 0.12, 0.8, 320, 110); }],
  'hit-bow': [0.35, 0.26, 0.06, o => { strike(o, 0, 0.7, 330, [[1, 1, 0.12], [1.5, 0.4, 0.08]]); air(o, 0.03, 0.14, 0.6, 3800, 1600, 3, fall); drop(o, 0.1, 0.12, 0.8, 240, 90); }],
  'hit-staff': [0.3, 0.26, 0.06, o => { strike(o, 0, 1, 260, WOOD); drop(o, 0, 0.12, 0.6, 180, 70); }],
  'hit-music': [0.7, 0.2, 0.08, o => { tune(o, [440, 554], 0.03, 1); drop(o, 0, 0.1, 0.5, 200, 80); }],
  'hit-claw': [0.3, 0.26, 0.08, o => { for (const at of [0, 0.03, 0.055]) air(o, at, 0.07, 0.8, 3000, 1100, 1.6, fall); drop(o, 0.02, 0.14, 0.8, 170, 62); }],
  crit: [0.6, 0.34, 0.08, o => { drop(o, 0, 0.3, 1.2, 240, 46); air(o, 0, 0.16, 1, 3600, 700, 1, fall); strike(o, 0.01, 0.35, 988, GLASS); }],
  miss: [0.22, 0.12, 0.08, o => air(o, 0, 0.2, 1, 900, 2600, 2, breath)],
  fire: [0.7, 0.24, 0.12, o => { air(o, 0, 0.6, 1, 500, 1500, 0.8, swell); for (let i = 0; i < 9; i++) air(o, 0.05 + i * 0.05, 0.03, 0.8, 2600, 1200, 2, fall); }],
  water: [0.7, 0.24, 0.12, o => { air(o, 0, 0.5, 0.8, 1500, 380, 1.4, swell); for (let i = 0; i < 6; i++) drop(o, 0.04 + i * 0.07, 0.08, 0.7, 380 + (i * 157) % 400, 900); }],
  wind: [0.8, 0.22, 0.12, o => { air(o, 0, 0.75, 1, 500, 2400, 2.6, breath); strike(o, 0.04, 0.2, 1480, GLASS); }],
  earth: [0.8, 0.34, 0.12, o => { drop(o, 0, 0.6, 1, 105, 32); air(o, 0, 0.5, 0.9, 700, 130, 0.9, fall); for (let i = 0; i < 4; i++) strike(o, 0.05 + i * 0.07, 0.4, 130 + i * 22, WOOD); }],
  poison: [0.6, 0.2, 0.12, o => { for (let i = 0; i < 7; i++) drop(o, i * 0.06, 0.09, 0.8, 200 + (i * 83) % 160, 420); }],
  holy: [1.2, 0.18, 0.15, o => { tune(o, [659, 831, 988, 1319], 0.05, 1, GLASS); }],
  shadow: [1, 0.26, 0.15, o => { drop(o, 0, 0.9, 1, 160, 52); air(o, 0, 0.8, 0.5, 320, 900, 2, breath); }],
  ghost: [1, 0.18, 0.15, o => { for (const f of [392, 415]) drop(o, 0, 0.9, 1, f, f * 1.5); }],
  heal: [1.2, 0.17, 0.2, o => tune(o, [523, 659, 784, 1047], 0.08)],
  buff: [1, 0.15, 0.2, o => { tune(o, [392, 587, 784], 0.07); air(o, 0, 0.7, 0.2, 1200, 4200, 2, breath); }],
  cast: [0.8, 0.09, 0.25, o => { for (const f of [294, 440, 443]) drop(o, 0, 0.75, 1, f, f * 1.12); }],
  level: [2.4, 0.3, 1, o => { tune(o, [392, 494, 587, 784], 0.11); strike(o, 0.46, 1, 1175, GLASS); strike(o, 0.46, 0.8, 392, HARP); }],
  job: [1.8, 0.26, 1, o => { tune(o, [440, 554, 659, 880], 0.1); strike(o, 0.42, 0.8, 1319, GLASS); }],
  quest: [2.2, 0.26, 0.5, o => { tune(o, [392, 523, 659, 523, 784], 0.13); strike(o, 0.66, 0.6, 1047, GLASS); }],
  pickup: [0.35, 0.17, 0.06, o => { drop(o, 0, 0.1, 0.8, 420, 700); strike(o, 0.05, 0.7, 880, GLASS); }],
  drop: [0.25, 0.1, 0.08, o => strike(o, 0, 1, 340, WOOD)],
  coins: [0.6, 0.18, 0.12, o => { for (const [i, f] of [1976, 2349, 2093, 2637].entries()) strike(o, i * 0.055, 0.9 - i * 0.12, f, [[1, 1, 0.2], [1.51, 0.5, 0.14], [2.6, 0.2, 0.08]]); }],
  door: [0.7, 0.24, 0.4, o => { voice(o, 0, 0.3, 0.3, 210, 290, { rough: 0.8, mouth: 1400 }); strike(o, 0.32, 1, 118, WOOD); air(o, 0.32, 0.1, 0.8, 700, 250, 1, fall); }],
  warp: [1.4, 0.2, 0.5, o => { air(o, 0, 1.2, 0.8, 300, 3600, 3, breath); tune(o, [523, 698, 1047, 1397], 0.12, 0.6, GLASS); }],
  click: [0.08, 0.13, 0.03, o => strike(o, 0, 1, 520, [[1, 1, 0.05], [2.4, 0.3, 0.03]])],
  open: [0.25, 0.13, 0.06, o => { air(o, 0, 0.16, 1, 900, 2600, 1.4, breath); strike(o, 0.06, 0.5, 392, WOOD); }],
  close: [0.22, 0.11, 0.06, o => { air(o, 0, 0.14, 1, 2200, 800, 1.4, breath); strike(o, 0.05, 0.5, 294, WOOD); }],
  page: [0.35, 0.15, 0.1, o => { air(o, 0, 0.16, 0.8, 2600, 4800, 1.2, breath); air(o, 0.13, 0.18, 1, 4600, 1900, 1.2, breath); }],
  no: [0.28, 0.15, 0.12, o => { strike(o, 0, 1, 196, WOOD); strike(o, 0.1, 1, 165, WOOD); }],
  point: [0.5, 0.16, 0.05, o => tune(o, [587, 880], 0.05)],
  wear: [0.4, 0.18, 0.1, o => { air(o, 0, 0.18, 0.8, 1400, 500, 1, breath); strike(o, 0.1, 0.5, 700, IRON); }],
  use: [0.5, 0.18, 0.1, o => { for (let i = 0; i < 3; i++) drop(o, i * 0.1, 0.09, 1, 230 + i * 45, 420 + i * 60); }],
  card: [1.3, 0.2, 0.2, o => { strike(o, 0, 0.6, 700, IRON); tune(o, [740, 932, 1109, 1480], 0.07, 0.8, GLASS); }],
  anvil: [1, 0.24, 0.2, o => { strike(o, 0, 1, 880, [[1, 1, 0.7], [1.47, 0.6, 0.5], [2.71, 0.4, 0.3]]); tune(o, [784, 1175], 0.12, 0.5, GLASS); }],
  break: [0.9, 0.3, 0.2, o => { air(o, 0, 0.3, 1, 3600, 900, 1, fall); for (const [i, f] of [710, 540, 830, 410, 330].entries()) strike(o, i * 0.06, 0.8, f, IRON); }],
  put: [0.3, 0.26, 0.1, o => { strike(o, 0, 1, 150, WOOD); air(o, 0, 0.08, 0.6, 500, 200, 1, fall); }],
  greet: [0.8, 0.12, 0.3, o => tune(o, [440, 659], 0.09)],
  heart: [1.2, 0.17, 0.3, o => tune(o, [523, 659, 988], 0.12, 1, GLASS)],
  hurt: [0.4, 0.2, 0.3, o => { drop(o, 0, 0.3, 1, 150, 60); air(o, 0, 0.1, 0.5, 900, 400, 1, fall); }],
  fallen: [2.4, 0.3, 1, o => tune(o, [330, 294, 247, 196], 0.28)],
  // One footstep for each kind of ground.
  'step-grass': [0.13, 0.05, 0.1, step(1700, 900, 0.8, 1)], 'step-earth': [0.13, 0.07, 0.1, step(500, 240, 0.9, 1)], 'step-stone': [0.13, 0.055, 0.1, step(1500, 700, 1.4, 0.7, 320)],
  'step-wood': [0.14, 0.08, 0.1, step(500, 220, 1, 0.6, 165)], 'step-sand': [0.16, 0.055, 0.1, step(2600, 1600, 0.7, 1)], 'step-snow': [0.18, 0.06, 0.1, o => { air(o, 0, 0.08, 1, 1900, 2600, 2, swell); air(o, 0.06, 0.1, 0.8, 1300, 800, 2, swell); }],
  'step-wet': [0.18, 0.07, 0.1, o => { air(o, 0, 0.1, 0.7, 900, 1700, 1.5, swell); drop(o, 0.03, 0.08, 0.7, 300, 620); }],
  // Monsters, by the shape of them.
  'cry-soft': cry(0.35, o => { drop(o, 0, 0.16, 1, 260, 540); drop(o, 0.13, 0.2, 0.8, 560, 220); }),
  'cry-squeak': cry(0.3, o => voice(o, 0, 0.24, 1, 720, 980, { mouth: 2200 })),
  'cry-buzz': cry(0.45, o => voice(o, 0, 0.42, 1, 190, 165, { rough: 1.2, mouth: 1700 })),
  'cry-click': cry(0.35, o => { for (let i = 0; i < 6; i++) strike(o, i * 0.045, 1 - i * 0.1, 900 + (i % 2) * 260, WOOD); }),
  'cry-growl': cry(0.7, o => voice(o, 0, 0.65, 1, 118, 84, { rough: 1.4, mouth: 620, shape: swell })),
  'cry-roar': [1.3, 0.3, 0.6, o => { voice(o, 0, 1.2, 1, 96, 58, { rough: 1.7, mouth: 520, shape: swell }); air(o, 0, 1, 0.3, 420, 180, 1, swell); }],
  'cry-hiss': cry(0.6, o => air(o, 0, 0.55, 1, 4600, 3300, 1, swell)),
  'cry-bird': cry(0.4, o => { voice(o, 0, 0.16, 1, 900, 1300, { mouth: 2600 }); voice(o, 0.15, 0.2, 0.9, 1250, 760, { mouth: 2600 }); }),
  'cry-bone': cry(0.5, o => { for (let i = 0; i < 7; i++) strike(o, i * 0.05 + (i % 3) * 0.012, 0.9, 420 + (i * 131) % 300, WOOD); }),
  'cry-moan': cry(1, o => voice(o, 0, 0.95, 1, 230, 168, { mouth: 560, rough: 0.2 })),
  'cry-stone': cry(0.8, o => { air(o, 0, 0.6, 1, 260, 120, 1, swell); for (let i = 0; i < 4; i++) strike(o, i * 0.11, 0.7, 98 + i * 13, WOOD); }),
  'cry-croak': cry(0.45, o => { voice(o, 0, 0.16, 1, 105, 130, { rough: 1.3, mouth: 780 }); voice(o, 0.19, 0.2, 1, 120, 95, { rough: 1.3, mouth: 780 }); }),
  // One syllable, tuned to whoever speaks.
  talk: [0.11, 0.1, 0.04, o => voice(o, 0, 0.1, 1, 215, 228, { mouth: 1100 })],
  bird: [0.6, 0.03, 0.6, o => { for (let i = 0; i < 4; i++) drop(o, i * 0.12, 0.09, 1, 2600 + (i % 2) * 500, 3300); }],
};
const CRIES = { blob: 'soft', mushroom: 'soft', worm: 'soft', plant: 'soft', rabbit: 'squeak', fish: 'squeak', bee: 'buzz', beetle: 'click', spider: 'click', crab: 'click', scorpion: 'click', boar: 'growl', wolf: 'growl', bear: 'growl', cat: 'growl', dragon: 'roar', yeti: 'roar', snake: 'hiss', bird: 'bird', bat: 'squeak', skeleton: 'bone', armour: 'bone', ghost: 'moan', eye: 'moan', golem: 'stone', tree: 'stone', elemental: 'stone', frog: 'croak' };
const WEAPONS = { sword: 'blade', greatsword: 'heavy', dagger: 'pierce', katar: 'pierce', spear: 'pierce', axe: 'heavy', mace: 'heavy', staff: 'staff', book: 'staff', bow: 'bow', knuckle: 'fist', fist: 'fist', instrument: 'music' };
const GROUNDS = { '.': 'grass', ',': 'grass', f: 'grass', ':': 'earth', '#': 'stone', '=': 'wood', s: 'sand', n: 'snow', i: 'stone', m: 'wet', c: 'stone', t: 'stone', r: 'grass', b: 'wood', o: 'earth' };

/** What never stops while it is near: [seconds, loudest, recipe]. */
const LOOPS = {
  wind: [8, 0.07, o => { air(o, 0, 10, 1, 190, 190, 0.7, () => 1); air(o, 0, 10, 0.12, 620, 540, 6, t => 0.5 + 0.5 * Math.sin(t * 19)); }],
  water: [6, 0.07, o => { air(o, 0, 8, 1, 700, 700, 0.6, t => 0.75 + 0.25 * Math.sin(t * 25)); for (let at = 0; at < 7.8; at += 0.09 + Math.random() * 0.2) drop(o, at, 0.07, 0.25, 350 + Math.random() * 300, 800); }],
  insects: [7, 0.02, o => { for (const [pitch, every, level] of [[4150, 0.62, 1], [4420, 0.83, 0.6], [3900, 1.07, 0.5]]) for (let at = Math.random() * every; at < 8.8; at += every * (0.95 + Math.random() * 0.1)) for (let k = 0; k < 4; k++) drop(o, at + k * 0.034, 0.03, level, pitch, pitch); }],
  fire: [5, 0.12, o => { air(o, 0, 7, 1, 170, 170, 0.8, () => 1); for (let at = 0; at < 6.9; at += 0.02 + Math.random() ** 2 * 0.16) air(o, at, 0.012 + Math.random() * 0.03, 0.3 + Math.random() ** 3, 1400 + Math.random() * 3200, 900, 2, fall); }],
  sizzle: [4, 0.06, o => { air(o, 0, 6, 1, 3400, 3400, 0.7, t => 0.7 + 0.3 * Math.sin(t * 40)); for (let at = 0; at < 5.9; at += 0.05 + Math.random() * 0.14) air(o, at, 0.02, 0.9, 2400, 1500, 2, fall); }],
  cave: [8, 0.08, o => { for (let i = 0; i < o.length; i++) { const a = 2 * Math.PI * i / RATE; o[i] = Math.sin(a * 55) + 0.5 * Math.sin(a * 82.5) + 0.3 * Math.sin(a * 110.25); } }],
};

/* ================================================================ 3. Music */

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], LYDIAN = [0, 2, 4, 6, 7, 9, 11], SAND = [0, 1, 4, 5, 7, 8, 10], DARK = [0, 2, 3, 5, 7, 8, 11];

/**
 * A piece: `key` is the middle note, `beat` the eighths in a bar, `pace` eighths a minute. `chords` and the melodies `a` and `b` are eight bars each.
 * A melody note is step.length, in steps of the scale (7 is an octave) and eighths; _ is a rest. `pattern` picks tones of the chord, one an eighth.
 */
export const THEMES = {
  day: { key: 65, scale: MAJOR, beat: 6, pace: 208, lead: 'flute', soft: 'harp', pattern: [0, 2, 4, 7, 4, 2], rest: 9, chords: [[0, 3, 0, 4, 5, 3, 4, 0], [5, 2, 5, 2, 3, 0, 3, 0]],
    a: '4.2 5.1 4.1 2.2 3.2 5.2 7.2 4.3 2.1 0.2 1.4 _.2 5.2 7.1 5.1 4.2 3.2 4.1 3.1 2.2 1.2 2.1 3.1 1.2 0.4 _.2', b: '7.3 8.1 7.2 6.2 4.2 2.2 7.3 5.1 4.2 4.4 _.2 5.2 3.2 5.2 4.2 2.2 4.2 3.1 4.1 3.1 2.1 1.2 0.4 _.2' },
  night: { key: 60, scale: DORIAN, beat: 6, pace: 126, lead: 'harp', soft: 'pad', pattern: [0, -1, 4, -1, 2, -1], rest: 14, chords: [[0, 3, 0, 6, 0, 3, 4, 0], [2, 3, 0, 3, 2, 3, 4, 0]],
    a: '4.4 2.2 3.4 5.2 4.6 _.4 1.2 2.4 4.2 3.3 2.1 3.2 1.4 4.2 0.4 _.2', b: '6.4 4.2 5.4 3.2 4.6 _.4 3.2 4.4 6.2 5.3 3.1 1.2 1.4 3.2 0.4 _.2' },
  fields: { key: 62, scale: MAJOR, beat: 8, pace: 232, lead: 'flute', soft: 'harp', pattern: [0, 4, 2, 4, 7, 4, 2, 4], drum: true, rest: 8, chords: [[0, 0, 3, 0, 5, 3, 4, 4], [3, 4, 2, 5, 3, 4, 0, 0]],
    a: '0.2 2.2 4.3 5.1 4.4 _.2 2.2 3.2 5.2 7.3 5.1 4.6 _.2 5.2 7.2 9.3 7.1 5.4 3.2 5.2 4.3 3.1 1.2 2.2 1.6 _.2', b: '5.3 4.1 3.2 5.2 6.3 5.1 4.4 6.3 4.1 2.2 4.2 5.6 _.2 5.2 7.2 8.2 7.2 6.2 4.2 8.3 6.1 7.6 _.2 4.4 _.4' },
  desert: { key: 62, scale: SAND, beat: 8, pace: 192, lead: 'reed', soft: 'harp', pattern: [0, -1, 4, 0, -1, 4, 7, -1], drum: true, rest: 10, chords: [[0, 0, 1, 0, 3, 0, 1, 0], [3, 3, 0, 0, 1, 1, 0, 0]],
    a: '4.3 5.1 4.2 2.2 4.6 _.2 3.2 1.2 3.2 5.2 4.3 2.1 0.4 3.3 5.1 7.2 5.2 4.6 _.2 5.2 3.2 1.4 0.6 _.2', b: '7.4 5.2 3.2 5.3 7.1 5.4 4.2 7.2 4.4 2.6 _.2 1.2 3.2 5.2 3.2 5.2 3.2 1.4 0.3 1.1 2.4 0.4 _.4' },
  snow: { key: 64, scale: LYDIAN, beat: 6, pace: 138, lead: 'bell', soft: 'pad', pattern: [0, 4, -1, 7, -1, 4], rest: 12, chords: [[0, 1, 0, 4, 2, 1, 4, 0], [2, 5, 1, 4, 2, 5, 4, 0]],
    a: '4.2 7.4 5.2 3.4 4.2 2.4 1.4 _.2 4.2 7.4 5.2 8.4 6.2 8.4 7.4 _.2', b: '6.2 8.4 7.2 9.4 5.2 8.4 6.4 _.2 6.2 4.4 5.2 7.4 6.2 4.4 4.4 _.2' },
  dungeon: { key: 57, scale: DARK, beat: 8, pace: 132, lead: 'reed', soft: 'pad', pattern: [0, -1, -1, 4, -1, -1, 2, -1], rest: 12, chords: [[0, 0, 5, 4, 0, 3, 4, 0], [3, 0, 5, 4, 3, 0, 4, 0]],
    a: '0.4 2.4 4.6 _.2 5.4 7.4 6.6 _.2 7.4 4.4 5.2 3.2 1.4 1.3 6.1 4.4 0.4 _.4', b: '5.4 3.4 4.6 _.2 7.3 5.1 2.4 1.6 _.2 5.4 7.4 4.3 2.1 0.4 1.4 -1.4 0.4 _.4' },
  boss: { key: 62, scale: DARK, beat: 8, pace: 300, lead: 'reed', soft: 'harp', pattern: [0, 7, 4, 7, 2, 7, 4, 7], drum: true, bass: true, rest: 0, chords: [[0, 0, 5, 5, 3, 3, 4, 4], [0, 5, 3, 4, 0, 5, 4, 0]],
    a: '0.3 2.3 4.2 7.6 _.2 5.3 4.3 2.2 5.6 _.2 3.3 5.3 7.2 10.4 7.4 6.3 4.3 8.2 6.6 _.2', b: '7.2 6.2 7.2 9.2 7.4 5.4 3.2 5.2 7.2 5.2 6.4 4.4 7.2 9.2 11.4 9.2 7.2 5.4 8.2 6.2 4.2 6.2 7.6 _.2' },
  romance: { key: 60, scale: MAJOR, beat: 6, pace: 150, lead: 'viol', soft: 'harp', pattern: [0, 4, 7, 9, 7, 4], rest: 6, chords: [[0, 5, 3, 4, 2, 5, 1, 4], [3, 4, 2, 5, 3, 4, 0, 0]],
    a: '4.3 5.1 4.2 7.4 5.2 5.3 4.1 3.2 1.4 4.2 6.3 4.1 2.2 5.4 7.2 5.2 3.2 1.2 4.4 _.2', b: '7.3 5.1 3.2 8.4 6.2 6.3 4.1 2.2 5.4 _.2 5.2 7.2 9.2 8.4 6.2 7.6 _.6' },
  home: { key: 67, scale: MAJOR, beat: 6, pace: 144, lead: 'harp', soft: 'pad', pattern: [0, -1, 2, -1, 4, -1], rest: 13, chords: [[0, 5, 3, 4, 0, 5, 4, 0], [3, 0, 3, 4, 5, 3, 4, 0]],
    a: '2.2 4.4 2.2 0.4 3.2 5.2 3.2 1.4 _.2 4.2 2.4 0.2 -2.4 1.2 -1.4 0.4 _.2', b: '5.2 3.4 4.2 2.4 5.2 7.2 5.2 4.4 _.2 5.2 7.4 5.2 3.4 1.2 3.2 1.2 0.4 _.2' },
  battle: { key: 57, scale: DORIAN, beat: 8, pace: 268, lead: 'viol', soft: 'harp', pattern: [0, 4, 7, 4, 0, 4, 7, 4], drum: true, bass: true, rest: 2, chords: [[0, 0, 6, 6, 3, 3, 4, 0], [2, 6, 0, 3, 2, 6, 4, 0]],
    a: '0.3 2.1 4.4 7.3 6.1 4.4 3.3 1.1 6.4 8.6 _.2 7.3 5.1 3.4 5.2 7.2 5.4 4.2 6.2 8.2 6.2 7.6 _.2', b: '9.3 8.1 6.4 8.3 6.1 3.4 7.2 4.2 2.4 5.6 _.2 4.2 6.2 9.4 8.2 6.2 3.4 4.3 6.1 8.4 7.6 _.2' },
};
export const readTune = text => text.split(' ').map(n => { const [step, long] = n.split('.'); return { step: step === '_' ? null : +step, long: +long }; });

/** name: [the note it is recorded at, seconds, loudness, attack, release, recipe] */
const PLAYERS = {
  harp: [60, 2, 0.2, 0.003, 0.6, o => strike(o, 0, 1, 261.63, [[1, 1, 1.7], [2, 0.42, 1], [3, 0.2, 0.6], [4, 0.09, 0.4], [5.02, 0.05, 0.2]])],
  bell: [72, 2.2, 0.13, 0.002, 0.9, o => strike(o, 0, 1, 523.25, [[1, 1, 2], [2.01, 0.25, 1.1], [3.9, 0.12, 0.5]])],
  flute: [72, 3.2, 0.12, 0.05, 0.16, o => { sung(o, 523.25, [1, 0.24, 0.1, 0.03], 5, 0.004); air(o, 0, 3.2, 0.05, 1050, 1050, 6, () => 1); }],
  reed: [67, 3.2, 0.1, 0.05, 0.16, o => sung(o, 392, [1, 0.16, 0.5, 0.1, 0.24, 0.05, 0.1], 5.2, 0.005)],
  viol: [67, 3.2, 0.12, 0.11, 0.24, o => sung(o, 392, [1, 0.55, 0.34, 0.2, 0.12, 0.07], 5.6, 0.006)],
  pad: [60, 6, 0.07, 0.7, 1.4, o => { for (const f of [261.63, 262.9, 260.5]) sung(o, f, [1, 0.3, 0.1], 0.3, 0.001); }],
};
/** A held note with a little life in it. */
function sung(o, pitch, partials, wave, depth) {
  let phase = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / RATE;
    phase += 2 * Math.PI * pitch * (1 + depth * Math.min(1, t * 2) * Math.sin(2 * Math.PI * wave * t)) / RATE;
    for (let k = 0; k < partials.length; k++) o[i] += partials[k] * Math.sin(phase * (k + 1));
  }
}

/* ================================================================ 4. Mixer */

const MOST = 8, MOST_NOTES = 13;        // effects and notes at once
const AHEAD = 0.45;                     // seconds of music written in advance

export function createSound() {
  const vol = { music: 0.6, effects: 0.8, muted: false };
  try { Object.assign(vol, JSON.parse(localStorage.getItem(KEEP))); } catch { /* blocked or damaged: the usual volumes */ }
  let ctx = null, master, music, effects, near, echo, voices = 0, notes = 0, now = null, forced = null, scene = 'title', purse = null, stride = 0, looked = 0, nextBird = 0;
  const made = {}, players = {}, loops = {};

  const gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(vol)); } catch { /* not kept then */ } };
  function settle() {
    if (!ctx) return;
    master.gain.setTargetAtTime(vol.muted ? 0 : 0.9, ctx.currentTime, 0.05);
    music.gain.setTargetAtTime(vol.music, ctx.currentTime, 0.08);
    effects.gain.setTargetAtTime(vol.effects, ctx.currentTime, 0.05);
  }

  /** Call from a tap or a key press; browsers refuse sound before one. Safe to call again. */
  function unlock() {
    if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
    try { ctx = new AudioContext({ sampleRate: RATE }); } catch { return; }
    // The compressor holds a crowd of sounds together, and the ceiling rounds off what still gets past it.
    const ceiling = ctx.createWaveShaper(), guard = ctx.createDynamicsCompressor(), room = ctx.createConvolver();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = (i / 1024 - 1) * 2, a = Math.abs(v); return a < 0.7 ? v : Math.sign(v) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); });
    ceiling.connect(ctx.destination);
    guard.threshold.value = -16;
    guard.ratio.value = 5;
    guard.connect(gain(0.5, ceiling));
    master = gain(0, guard);
    music = gain(0, master);
    effects = gain(0, master);
    near = gain(1, effects);
    room.buffer = bake(1.8, o => air(o, 0, 1.8, 1, 2400, 500, 0.7, t => (1 - t) ** 4));
    room.connect(gain(0.4, master));
    echo = gain(0.3, room);
    settle();
    setInterval(tend, 140);
  }

  function ready(name) { const s = SOUNDS[name]; return (made[name] ??= { buffer: bake(s[0], s[3]), level: s[1], gap: s[2], free: 0 }); }

  /** One effect. `level` 0 to 1 for how near it is, `pan` -1 to 1, `rate` for pitch, `after` seconds to wait. */
  function play(name, { level = 1, pan = 0, rate = 0.96 + Math.random() * 0.08, after = 0 } = {}) {
    if (!ctx || ctx.state !== 'running' || vol.muted || !SOUNDS[name] || level < 0.04) return;
    const s = ready(name), at = ctx.currentTime + after;
    if (at < s.free || voices >= MOST) return;
    s.free = at + s.gap;
    const source = ctx.createBufferSource(), side = ctx.createStereoPanner(), loud = gain(s.level * level, side);
    source.buffer = s.buffer;
    source.playbackRate.value = rate;
    side.pan.value = clamp(pan, -0.7, 0.7);
    side.connect(near);
    source.connect(loud);
    voices++;
    source.onended = () => { voices--; side.disconnect(); };
    source.start(at);
  }

  /** A few syllables in someone's own voice. */
  function blip(who, words = 4) {
    const own = [...who.name].reduce((n, c) => n + c.charCodeAt(0), 0) % 13, base = (who.female ? 1.55 : 0.82) * (0.9 + own / 60) * (2 - (who.look?.height ?? 1));
    for (let i = 0; i < words; i++) play('talk', { rate: base * (0.94 + ((own + i * 5) % 7) / 40), after: i * 0.095, level: 0.9 });
  }

  /* ------------------------------------------------ Music */

  function sing(name, midi, at, long, level, to) {
    if (notes >= MOST_NOTES) return;
    const [base, seconds, loud, attack, release, recipe] = PLAYERS[name], source = ctx.createBufferSource(), g = gain(0, to);
    source.buffer = players[name] ??= bake(seconds, recipe);
    const rate = source.playbackRate.value = 2 ** ((midi - base) / 12), end = Math.min(at + long + release, at + seconds / rate);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud * level, at + attack);
    g.gain.setValueAtTime(loud * level, Math.max(at + attack, end - release));
    g.gain.linearRampToValueAtTime(0, end);
    source.connect(g);
    notes++;
    source.onended = () => { notes--; g.disconnect(); };
    source.start(at);
    source.stop(end + 0.02);
  }
  const pitch = (t, step) => t.key + 12 * Math.floor(step / 7) + t.scale[((step % 7) + 7) % 7];

  /** Starts a piece, or lets the one playing fade under the next. */
  function change(name) {
    if (now?.name === name) return;
    if (now) { const old = now.out; old.gain.cancelScheduledValues(ctx.currentTime); old.gain.setTargetAtTime(0, ctx.currentTime, name === 'boss' || name === 'battle' ? 0.4 : 1.1); setTimeout(() => old.disconnect(), 6000); }
    const out = gain(0, music), t = THEMES[name], start = ctx.currentTime + (now ? (name === 'boss' || name === 'battle' ? 0.5 : 2) : 0.4);
    out.connect(echo);
    out.gain.setTargetAtTime(1, start, 0.8);
    now = { name, t, out, at: start, bar: 0, round: 0, a: bars(t, t.a), b: bars(t, t.b) };
  }
  /** The notes of a melody by the bar they begin in: [step, eighth in the bar, length]. */
  function bars(t, text) {
    const list = Array.from({ length: 8 }, () => []);
    let at = 0;
    for (const n of readTune(text)) { if (n.step !== null) list[Math.floor(at / t.beat)].push([n.step, at % t.beat, n.long]); at += n.long; }
    return list;
  }
  /** Writes one bar: chord, bass, and the melody in A A B A. Every other round the melody rests for a verse. */
  function writeBar() {
    const { t, out, at, bar } = now, verse = Math.floor(bar / 8), i = bar % 8, second = verse === 2, eighth = 60 / t.pace, chord = t.chords[second ? 1 : 0][i], silent = now.round % 2 === 1 && verse === 1;
    t.pattern.forEach((tone, k) => { if (tone >= 0) sing(t.soft === 'pad' ? 'harp' : t.soft, pitch(t, chord + tone) - 12, at + k * eighth, eighth * 1.6, (k ? 0.42 : 0.6) * (0.9 + Math.random() * 0.2), out); });
    if (t.soft === 'pad') for (const tone of [0, 2, 4]) sing('pad', pitch(t, chord + tone) - 12, at, eighth * t.beat, 0.8, out);
    for (const k of t.bass ? [0, 3, 6] : [0]) sing('harp', pitch(t, chord) - 24, at + k * eighth, eighth * 3, 0.85, out);
    if (t.drum) for (const k of t.bass ? [0, 3, 4, 6] : [0, 5]) beat(at + k * eighth, k ? 0.5 : 1, out);
    if (!silent) for (const [step, k, long] of (second ? now.b : now.a)[i]) sing(t.lead, pitch(t, step), at + k * eighth + Math.random() * 0.012, long * eighth * 0.94, 0.85 + (k ? 0 : 0.12), out);
    now.at += eighth * t.beat;
    if (++now.bar === 32) { now.bar = 0; now.round++; now.at += t.rest + Math.random() * t.rest; }
  }
  function beat(at, level, to) {
    if (notes >= MOST_NOTES) return;
    const source = ctx.createBufferSource(), g = gain(0.12 * level, to);
    source.buffer = players.drum ??= bake(0.3, o => { drop(o, 0, 0.26, 1, 150, 62); air(o, 0, 0.03, 0.4, 1200, 500, 1, fall); });
    source.connect(g);
    notes++;
    source.onended = () => { notes--; g.disconnect(); };
    source.start(at);
  }
  function tend() {
    if (ctx.state !== 'running') return;
    if (forced && ctx.currentTime > forced.until) forced = null;
    const wanted = forced?.name ?? scene;
    change(wanted === 'title' ? 'home' : wanted);
    // After a pause or a slow page the piece goes on from now, without a burst of missed notes.
    if (now.at < ctx.currentTime) now.at = ctx.currentTime + 0.05;
    while (now.at < ctx.currentTime + AHEAD) writeBar();
  }

  /* ------------------------------------------------ The world */

  function steer(name, level) {
    const it = loops[name];
    if (!it && level < 0.02) return;
    if (!it) {
      const [seconds, loudest, recipe] = LOOPS[name], source = ctx.createBufferSource(), g = gain(0, near);
      source.buffer = bakeLoop(seconds, recipe);
      source.loop = true;
      source.connect(g);
      source.start();
      loops[name] = { g, loudest, now: 0 };
      return steer(name, level);
    }
    if (Math.abs(level - it.now) < 0.02 && (level > 0 || it.now === 0)) return;
    it.now = level;
    it.g.gain.setTargetAtTime(level * it.loudest, ctx.currentTime, 0.6);
  }

  /** Which piece belongs to this moment. */
  function choose(S) {
    const map = MAPS[S.player.map], t = hour(S), foes = S.mobs.filter(m => m.hp > 0 && m.target);
    if (foes.some(m => MONSTERS[m.type].boss)) return 'boss';
    if (S.social?.town?.date?.since) return 'romance';
    if (foes.length >= 2 || (foes.length && scene === 'battle')) return 'battle';
    if (map.id === 'home') return 'home';
    if (map.theme === 'town' || map.theme === 'indoor') return t >= 7 && t < 20 ? 'day' : 'night';
    return { desert: 'desert', snowfield: 'snow', mine: 'dungeon', crypt: 'dungeon', keep: 'dungeon', marsh: 'dungeon', ruins: 'dungeon' }[map.theme] ?? 'fields';
  }

  /** Four times a second: the piece, and what can be heard around him. */
  function listen(S) {
    const p = S.player, map = MAPS[p.map], t = hour(S), act = S.life?.act?.id ?? '', dark = t >= 20.5 || t < 5.5;
    scene = choose(S);
    let wet = map.id === 'bathhouse' ? 0.6 : 0;
    for (let y = -5; y <= 5 && wet < 1; y++) for (let x = -6; x <= 6; x++) if (map.ground[Math.floor(p.y) + y]?.[Math.floor(p.x) + x] === '~') wet = Math.max(wet, 1 - Math.hypot(x, y) / 7);
    const hearth = map.objects.reduce((n, o) => (['fireplace', 'fountain', 'forge', 'campfire'].includes(o.type) ? { ...n, [o.type === 'fountain' ? 'water' : 'fire']: Math.max(n[o.type === 'fountain' ? 'water' : 'fire'], 1 - distance(p, { x: o.x + (o.w ?? 1) / 2, y: o.y + (o.h ?? 1) / 2 }) / 9) } : n), { water: 0, fire: 0 });
    steer('water', Math.max(wet, hearth.water, 0));
    steer('fire', Math.max(0, hearth.fire));
    steer('sizzle', act.startsWith('cook:') ? 1 : 0);
    steer('insects', dark && !map.indoor && ['town', 'meadow', 'woods', 'marsh', 'shore'].includes(map.theme) ? 1 : 0);
    steer('wind', { snowfield: 1, desert: 0.6, ruins: 0.7, shore: 0.4 }[map.theme] ?? 0);
    steer('cave', ['mine', 'crypt', 'keep'].includes(map.theme) ? 0.7 : 0);
    if (!dark && !map.indoor && ['town', 'meadow', 'woods'].includes(map.theme) && ctx.currentTime > nextBird) { nextBird = ctx.currentTime + 4 + Math.random() * 9; play('bird', { pan: Math.random() * 1.4 - 0.7, rate: 0.8 + Math.random() * 0.4 }); }
  }

  const who = (S, id) => (id === 'player' ? S.player : S.people[id] ?? S.mobs.find(m => m.id === id));
  /** How loud and from which side something at (x, y) is heard. */
  function from(S, at) { const d = at ? distance(at, S.player) : 0; return { level: clamp(1.15 - d / 15, 0, 1), pan: at ? (at.x - S.player.x) / 12 : 0 }; }
  function weaponOf(S, a) { if (!a || a.kind === 'mob') return 'claw'; return WEAPONS[ITEMS[S.gear[a.equip?.weapon]?.item]?.weapon ?? 'fist'] ?? 'fist'; }

  function hear(S, e) {
    switch (e.t) {
      case 'hit': {
        const to = who(S, e.at), where = from(S, to);
        if (e.miss) return play('miss', where);
        play(e.crit ? 'crit' : `hit-${weaponOf(S, who(S, e.from))}`, where);
        if (SOUNDS[e.el]) play(e.el, { ...where, level: where.level * 0.7 });
        if (e.at === 'player') play('hurt', { level: 0.6 });
        else if (to?.kind === 'mob' && Math.random() < 0.2) play(`cry-${CRIES[MONSTERS[to.type].look.body]}`, { ...where, level: where.level * 0.6 });
        return;
      }
      case 'die': {
        const it = who(S, e.at);
        if (e.at === 'player') return play('fallen');
        if (it?.kind === 'mob') play(`cry-${CRIES[MONSTERS[it.type].look.body]}`, { ...from(S, it), rate: MONSTERS[it.type].boss ? 0.6 : 0.82 });
        return;
      }
      case 'heal': return play('heal', from(S, who(S, e.at)));
      case 'cast': return e.skill && play('cast', from(S, who(S, e.who)));
      case 'skill': { const k = SKILLS[e.skill]; if (!k) return; return play(k.type === 'heal' ? 'heal' : SOUNDS[k.element] ? k.element : k.type === 'buff' || k.type === 'toggle' ? 'buff' : 'wind', from(S, who(S, e.from) ?? e)); }
      case 'level': return play('level', { rate: 1, level: e.who === 'player' ? 1 : 0.4 });
      case 'job': return play('job', { rate: 1, level: e.who === 'player' ? 1 : 0.4 });
      case 'drop': return play('drop');
      case 'pickup': return play('pickup');
      case 'map': return play(MAPS[e.map].indoor || S.player.map !== e.map ? 'door' : 'open');
      case 'say': return PEOPLE[e.who] && from(S, who(S, e.who)).level > 0.3 && blip(PEOPLE[e.who], 3);
      case 'emote': { const it = who(S, e.who); if (e.e === 'heart') play('heart', from(S, it)); else if (e.e === 'anger' && it?.kind === 'mob') play(`cry-${CRIES[MONSTERS[it.type].look.body]}`, from(S, it)); return; }
    }
  }

  function footsteps(S, dt) {
    const p = S.player;
    if (p.act !== 'walk') { stride = 0.1; return; }
    if ((stride -= dt) > 0) return;
    stride = 0.3;
    play(`step-${GROUNDS[MAPS[p.map].ground[Math.floor(p.y)]?.[Math.floor(p.x)]] ?? 'earth'}`, { rate: 0.88 + Math.random() * 0.24 });
  }

  function frame(S, events, dt) {
    if (!ctx || ctx.state !== 'running') { purse = S.coins; return; }
    for (const e of events) hear(S, e);
    if (purse !== null && S.coins !== purse) play('coins');
    purse = S.coins;
    footsteps(S, dt);
    if ((looked -= dt) <= 0) { looked = 0.25; listen(S); }
  }

  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

  return {
    unlock, frame, play, blip,
    /** Outside the world's own choice: the title, or a piece for some seconds. */
    scene(name, seconds = 0) { if (seconds) forced = { name, until: (ctx?.currentTime ?? 0) + seconds }; else { scene = name; purse = null; if (ctx) for (const loop in loops) steer(loop, 0); } },
    mute(on) { vol.muted = on; settle(); keep(); },
    setVolume(kind, v) { vol[kind] = clamp(v, 0, 1); settle(); keep(); },
    levels: () => ({ ...vol }),
    /** For tests: what is sounding now. */
    stats: () => ({ state: ctx?.state ?? 'locked', voices, notes, piece: now?.name ?? null, loops: Object.fromEntries(Object.entries(loops).map(([k, l]) => [k, l.now])) }),
  };
}
