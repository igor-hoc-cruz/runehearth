/**
 * Puts the parts together: the loop, the player's mouse, keys and fingers, and saving.
 * The rules live in world.js, the pictures in render.js and the screens in ui.js.
 */
import { DT, actorById, alive, distance, hostile } from './state.js';
import { ahead, newGame, objectsHere, order, pack, step, unpack } from './world.js';
import { SKILLS } from './data/skills.js';
import { ITEMS } from './data/items.js';
import { hasEffect, useItem } from './rules/combat.js';
import { createRenderer } from './render.js';
import { createSound } from './sound.js';
import { createUi } from './ui.js';

const SAVE = 'runehearth.save', AUTOSAVE = 20000;
const MOST_STEPS = 260;       // in one frame, so a slow computer slows the game down instead of choking on it
const SLEEP_SPEED = 90;       // how fast the night passes

const canvas = document.getElementById('world'), note = document.getElementById('note');
const renderer = startRenderer(), sound = createSound();
let S = null, speed = 1, paused = false, owed = 0, last = 0;
let hover = null, aim = null;  // aim: a skill or a piece of furniture waiting for the player to choose where

function say(text) { note.textContent = text; note.hidden = !text; }

/** Without graphics there is no game, so the page says why instead of staying empty. */
function startRenderer() {
  try { return createRenderer(canvas); } catch (error) { say(error.message); throw error; }
}

/* ---------------------------------------------------------------- What the screens may do */

const game = {
  get S() { return S; },
  get speed() { return speed; },
  get paused() { return paused; },
  get aim() { return aim; },
  renderer, sound,
  order: wish => order(S, wish),
  setSpeed(n) { speed = n; paused = false; },
  setPaused(on) { paused = on; },
  setAim(what) { aim = what; },            // { skill } | { furniture: itemId, dir } | null
  hasSave: () => readSave(SAVE) !== null,
  start(choices) { S = newGame(choices); begin(); },
  resume() {
    const text = readSave(SAVE) ?? '';
    try { S = unpack(text); } catch (error) {
      try { localStorage.setItem(SAVE + '.damaged', text); } catch { /* full or blocked: nothing more to do */ }
      return error.message;
    }
    begin();
    return null;
  },
  save, quit() { if (!save()) return; S = null; say(''); ui.title(); },
  exportSave: () => pack(S),
  importSave(text) { const next = unpack(text); S = next; begin(); },
  castSlot, tapWorld,
};
const ui = createUi(game);

function readSave(key) { try { return localStorage.getItem(key); } catch { return null; } }

function save() {
  if (!S) return true;
  try { localStorage.setItem(SAVE, pack(S)); return true; } catch { ui.toast("The game couldn't be saved in this browser", 'bad'); return false; }
}

function begin() {
  speed = 1;
  paused = false;
  owed = 0;
  aim = hover = null;
  renderer.setMap(S.player.map, S);
  ui.play();
  save();
}

/* ---------------------------------------------------------------- The loop */

function frame(now) {
  requestAnimationFrame(frame);
  tick(Math.min(0.1, (now - last) / 1000));
  last = now;
}

function tick(dt) {
  if (!S) return;
  const ready = renderer.ready();
  if (ready !== note.hidden) say(ready ? '' : 'Painting the town…');
  if (!ready) return;
  if (!paused && !ui.holds()) {
    owed += dt * pace();
    let steps = Math.min(MOST_STEPS, Math.floor(owed / DT));
    owed = steps === MOST_STEPS ? 0 : owed - steps * DT;
    const fighting = inFight();
    while (steps-- > 0) {
      step(S);
      // Something has happened that the player should see at normal speed.
      if (S.fx.some(e => e.t === 'meet' || e.t === 'object' || e.t === 'map') || (!fighting && inFight())) break;
    }
  }
  const events = S.fx;
  for (const e of events) if (e.t === 'map') renderer.setMap(e.map, S);
  renderer.draw(S, paused || ui.holds() ? 0 : dt, { hover, aim });
  sound.frame(S, events, dt);
  ui.frame(events, dt);
  S.fx = [];
}

const inFight = () => S.mobs.some(m => m.target && alive(m));

/** Fast time is for daily life. A fight always runs at normal speed, and sleep passes quickly. */
function pace() {
  if (inFight()) return 1;
  return S.player.act === 'sleep' && S.life.act ? SLEEP_SPEED : speed;
}

/* ---------------------------------------------------------------- Pointing */

function look(e) {
  const box = canvas.getBoundingClientRect();
  return renderer.at(e.clientX - box.left, e.clientY - box.top);
}

/** One tap on the world: finish aiming, or do the obvious thing with whatever is there. */
function tapWorld(at, { menu = false } = {}) {
  if (!S || ui.holds()) return;
  if (aim) return finishAim(at);
  const who = at.id && actorById(S, at.id);
  if (who === S.player) return ui.openSelf();
  if (who?.kind === 'mob') return hostile(S, S.player, who) && game.order({ do: 'attack', id: who.id });
  if (who) return game.order({ do: 'talk', id: who.id });
  if (at.id) return game.order({ do: 'pickup', id: at.id });
  const object = at.object ?? objectsHere(S).find(o => at.x >= o.x && at.x < o.x + (o.w ?? 1) && at.y >= o.y && at.y < o.y + (o.h ?? 1) && o.type !== 'rug');
  if (object && (menu || ui.hasActions(object))) return game.order({ do: 'open', object });
  game.order({ do: 'walk', x: at.x, y: at.y });
}

function finishAim(at) {
  const what = aim;
  if (what.furniture) return ui.placeFurniture(what, Math.floor(at.x), Math.floor(at.y));
  const s = SKILLS[what.skill];
  if (s.target === 'ground') { aim = null; return game.order({ do: 'skill', skill: s.id, target: { x: at.x, y: at.y } }); }
  const who = at.id && actorById(S, at.id);
  if (!who) { aim = null; return; }
  aim = null;
  game.order({ do: 'skill', skill: s.id, target: who.id });
}

/** A slot on the hotbar: { skill } or { item }. */
function castSlot(slot) {
  if (!S || !slot || !alive(S.player)) return;
  if (slot.item) {
    const why = (S.bag[slot.item] ?? 0) > 0 ? useItem(S, slot.item) : `No ${ITEMS[slot.item].name} left`;
    if (typeof why === 'string') ui.toast(why, 'bad');
    return;
  }
  const s = SKILLS[slot.skill];
  if (!s || !S.player.skills[slot.skill] || s.type === 'passive') return;
  if (s.target === 'self' || s.target === null) return game.order({ do: 'skill', skill: s.id, target: null });
  const foe = S.player.target && actorById(S, S.player.target);
  if (s.target === 'foe' && alive(foe)) return game.order({ do: 'skill', skill: s.id, target: foe.id });
  if (s.target === 'foe') {
    const near = nearestFoe();
    if (near) return game.order({ do: 'skill', skill: s.id, target: near.id });
  }
  aim = aim?.skill === s.id ? null : { skill: s.id };
}

/** Only what is already hostile, so nobody attacks a calm creature by accident. */
const nearestFoe = () => S.mobs.filter(m => alive(m) && (m.angry || m.target) && distance(m, S.player) < 14 && !hasEffect(m, 'hide'))
  .sort((a, b) => distance(a, S.player) - distance(b, S.player))[0];

const fingers = new Map();
let pinch = 0, moved = false, holding = 0;

canvas.addEventListener('pointerdown', e => {
  sound.unlock();
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = fingers.size > 1;
  pinch = 0;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!S) return;
  const finger = fingers.get(e.pointerId);
  if (e.pointerType === 'mouse' || finger) hover = look(e);
  if (!finger) return;
  if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 12) moved = true;
  if (fingers.size === 2) {
    Object.assign(finger, { x: e.clientX, y: e.clientY });
    const [a, b] = fingers.values(), d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) renderer.zoomBy(d / pinch);
    pinch = d;
  } else if (moved && !aim && performance.now() > holding && !ui.holds()) {
    // Dragging leads him along, as in the old games.
    holding = performance.now() + 180;
    const at = look(e);
    game.order({ do: 'walk', x: at.x, y: at.y });
  }
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
  if (!fingers.delete(e.pointerId)) return;
  if (type === 'pointerup' && !moved && e.button !== 2) tapWorld(look(e));
});
canvas.addEventListener('pointerleave', () => { hover = null; });
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (aim) aim = null; else if (S && !ui.holds()) tapWorld(look(e), { menu: true });
});
canvas.addEventListener('wheel', e => { e.preventDefault(); renderer.zoomBy(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });

/* ---------------------------------------------------------------- Keys */

const PANELS = { KeyC: 'character', KeyK: 'skills', KeyB: 'bag', KeyL: 'life', KeyR: 'people', KeyJ: 'quests', KeyM: 'map', KeyO: 'party' };
const held = new Set(), STEPS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

addEventListener('keydown', e => {
  if (!S || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
  if (e.code === 'Escape') {
    if (aim) aim = null; else ui.escape();
    return e.preventDefault();
  }
  if (PANELS[e.code] && !e.repeat) return ui.toggle(PANELS[e.code]);
  if (ui.holds()) return;
  // Space and Enter on a focused button belong to that button.
  if (e.code === 'Space' && !e.target.closest?.('button, [role=button]')) { paused = !paused; return e.preventDefault(); }
  const slot = /^Digit([0-9])$/.exec(e.code);
  if (slot && !e.repeat) return castSlot(ui.slot((+slot[1] + 9) % 10));
  if (e.code === 'KeyX' && !e.repeat) return game.order({ do: 'sit' });
  if (e.code === 'KeyF' && !e.repeat) { const foe = nearestFoe(); if (foe) game.order({ do: 'attack', id: foe.id }); return; }
  if (STEPS[e.code] && !e.target.closest?.('[role=tablist], [role=slider]')) { held.add(e.code); steer(); e.preventDefault(); }
});
addEventListener('keyup', e => { if (held.delete(e.code)) steer(); });
addEventListener('blur', () => held.clear());

let steering = 0;
function steer() {
  clearTimeout(steering);
  if (!held.size || !S || ui.holds() || paused) return;
  let x = 0, y = 0;
  for (const code of held) { x += STEPS[code][0]; y += STEPS[code][1]; }
  if (x || y) game.order({ do: 'walk', ...ahead(S, x, y) });
  steering = setTimeout(steer, 110);
}

/* ---------------------------------------------------------------- Page */

addEventListener('resize', () => renderer.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);
setInterval(save, AUTOSAVE);

ui.title();
requestAnimationFrame(now => { last = now; frame(now); });

/** For tests from the console: run time without waiting for animation frames. */
window.RUNEHEARTH = {
  game, ui, renderer,
  get S() { return S; },
  run(seconds) { for (let i = 0; i < seconds / DT; i++) step(S); },
  tick,
};
