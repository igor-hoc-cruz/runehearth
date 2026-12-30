/**
 * The kernel every other file shares: the clock, chance, finding actors, who fights whom, and events.
 * The whole game is one plain object, S, so saving is JSON.stringify(S). DESIGN.md describes its shape.
 */

export const DT = 0.05;          // seconds in one step; the game only ever moves in whole steps
export const DAY = 1440;         // one second of play is one minute in the world
export const FIRST_MINUTE = 480; // the story starts on day 1 at 08:00

/** Minutes since midnight before day 1. */
export const minutes = S => FIRST_MINUTE + S.clock;
export const hour = S => (minutes(S) % DAY) / 60;
export const day = S => Math.floor(minutes(S) / DAY) + 1;

/** Chance comes from the save itself, so a test with the same seed always plays out the same. */
export function rand(S) {
  S.seed = (S.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const chance = (S, percent) => rand(S) * 100 < percent;
export const between = (S, low, high) => low + Math.floor(rand(S) * (high - low + 1));
export const pick = (S, list) => list[Math.floor(rand(S) * list.length)];

export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Everyone who can act on the player's map: him, the people there who are not behind a door, and the monsters. */
export function actorsHere(S) {
  return [S.player, ...Object.values(S.people).filter(p => p.map === S.player.map && !p.hidden), ...S.mobs];
}
export function actorById(S, id) {
  return id === S.player.id ? S.player : S.people[id] ?? S.mobs.find(m => m.id === id);
}
export const alive = a => !!a && a.hp > 0;
export const inParty = (S, a) => a === S.player || S.party.includes(a.id);

/** Monsters fight the party and nobody else. People are never anyone's enemy, humanoid monsters included. */
export function hostile(S, a, b) {
  if (a.kind === 'mob' && b.kind === 'mob') return false;
  if (a.kind === 'mob') return inParty(S, b);
  return b.kind === 'mob' && inParty(S, a);
}

/** Something to see or hear. The page empties S.fx after every frame; nothing in the rules may read it. */
export function emit(S, event) {
  if (S.fx.length < 400) S.fx.push(event);
}
export const note = (S, text, tone = 'plain') => emit(S, { t: 'note', text, tone });
