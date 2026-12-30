/**
 * The world itself: walking, monsters, companions, daily routines, loot, quests, trade and travel between maps.
 * `step(S)` moves everything on by DT. The page gives the player's wishes through `order(S, ...)`.
 */
import {
  DT, DAY, actorById, actorsHere, alive, between, chance, clamp, day, distance, emit, hostile, inParty, minutes, note, pick, rand,
} from './state.js';
import { ITEMS, SHOPS } from './data/items.js';
import { MONSTERS } from './data/monsters.js';
import { MAPS, PLACES, isClear, isOpen } from './data/maps.js';
import { QUESTS } from './data/quests.js';
import { PEOPLE } from './data/people.js';
import { SKILLS } from './data/skills.js';
import {
  addEffect, attack, autoBuild, blocked, canUse, derive, equip, gainExp, hasEffect, hooks, reveal, startSkill, stepCombat, stepZones, unseen,
} from './rules/combat.js';
import { feed, happen, minuteLife, moodBonus, newLife, newPeople, placeOf, startAct, stopAct } from './rules/life.js';
import { cheer, minuteSocial, newSocial, putOff, relation } from './rules/social.js';

const REACH = 1.6;          // cells from which one can talk, pick up or use something
const LEASH = 16;           // how far a monster follows before it goes home
const RESPAWN = [18, 40];   // seconds until a fallen monster's place is taken
const BOSS_RESPAWN = DAY;
const FOLLOW = 2.2;         // a companion closes up when further away than this
const CARD_PERCENT = 1;
const START = { 'paring-knife': 1, 'cotton-shirt': 1, 'tonic-red': 6, bread: 3, apple: 3, 'warp-feather': 1 };

hooks.moodBonus = moodBonus;

/* ---------------------------------------------------------------- A new game */

export function newGame({ name = 'Aren', look, traits = [], wish, seed = Date.now() | 0 } = {}) {
  const S = {
    v: 1, seed, clock: 0, nextId: 1, player: null, people: {}, mobs: [], party: [], bag: {}, gear: {}, coins: 300,
    drops: [], zones: [], respawns: [], quests: {}, flags: {}, home: { furniture: [] }, life: {}, social: {}, fx: [],
  };
  const door = MAPS.home.portals[0];
  S.player = {
    id: 'player', kind: 'player', name, map: 'home', x: door.x + 0.5, y: door.y - 1.5, dir: 0, hp: 1, sp: 1, lv: 1,
    stats: { str: 3, agi: 3, vit: 3, int: 3, dex: 3, luk: 3 }, statPoints: 24, // half of the 48 is spent, so nobody starts helpless
    skillPoints: 0,
    effects: [], cast: null, busyUntil: 0, nextHit: 0, cooldowns: {}, target: null, path: [], act: 'idle', order: null,
    job: 'novice', jobLv: 1, exp: 0, jobExp: 0, skills: {}, equip: {}, look, female: false,
  };
  if (!openFor(S, S.player.map, S.player.x, S.player.y)) Object.assign(S.player, nearestOpen(S, 'home', S.player.x, S.player.y));
  S.people = newPeople(S);
  for (const p of Object.values(S.people)) settle(S, p);
  S.life = newLife(S, { traits, wish });
  S.social = newSocial(S);
  for (const [item, n] of Object.entries(START)) give(S, item, n, true);
  for (const uid of Object.keys(S.gear)) equip(S, S.player, uid);
  S.fx = [];
  const { maxHp, maxSp } = derive(S, S.player);
  S.player.hp = maxHp;
  S.player.sp = maxSp;
  return S;
}

/** What a save needs. Events are only for the page. */
export const pack = S => JSON.stringify({ ...S, fx: [] });

export function unpack(text) {
  const S = JSON.parse(text);
  const whole = ['player', 'people', 'bag', 'gear', 'quests', 'flags', 'home', 'life', 'social'].every(k => S?.[k] && typeof S[k] === 'object')
    && ['mobs', 'party', 'drops', 'zones', 'respawns'].every(k => Array.isArray(S[k]));
  if (!whole || S.v !== 1 || !MAPS[S.player.map]) throw new Error('This save is from another version of the game.');
  S.fx = [];
  return S;
}

/* ---------------------------------------------------------------- Ground and paths */

/** Furniture the player has put down at home counts as solid too. */
export function openFor(S, map, x, y) {
  if (!isOpen(map, x, y)) return false;
  if (map !== 'home') return true;
  return !S.home.furniture.some(f => {
    const it = ITEMS[f.item];
    return it.object !== 'rug' && x >= f.x && x < f.x + (it.w ?? 1) && y >= f.y && y < f.y + (it.h ?? 1);
  });
}

export function nearestOpen(S, map, x, y, free = () => true) {
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let r = 0; r < 30; r++) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const at = { x: cx + i + 0.5, y: cy + j + 0.5 };
      if (openFor(S, map, at.x, at.y) && free(at)) return at;
    }
  }
  return { x, y };
}

/** A free cell by the player for a companion. Whoever joined earlier chooses first. */
function beside(S, c) {
  const taken = [S.player, ...S.party.slice(0, S.party.indexOf(c.id)).map(id => S.people[id])];
  return nearestOpen(S, S.player.map, S.player.x, S.player.y, at => !portalAt(S.player.map, at.x, at.y) && taken.every(o => o.map !== S.player.map || distance(o, at) > 0.9));
}

const AROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];

/**
 * The shortest way as a list of cell centres, without cutting corners. If the goal can't be stood on or reached,
 * the way leads to the closest cell that can. `near`: stop as soon as this close to the goal.
 * Nobody walks through a gate by accident: gates count as walls unless the goal is on one.
 */
export function findPath(S, map, from, to, near = 0) {
  const { w, h } = MAPS[map], cell = (x, y) => y * w + x;
  const sx = clamp(Math.floor(from.x), 0, w - 1), sy = clamp(Math.floor(from.y), 0, h - 1);
  const gx = clamp(to.x, 0.5, w - 0.5), gy = clamp(to.y, 0.5, h - 0.5);
  const cost = new Float32Array(w * h).fill(Infinity), back = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  const leaving = portalAt(map, gx, gy);
  const heap = [], left = (x, y) => Math.hypot(x + 0.5 - gx, y + 0.5 - gy);
  const push = (f, c) => {
    let i = heap.push([f, c]) - 1;
    for (; i && heap[(i - 1) >> 1][0] > f; i = (i - 1) >> 1) heap[i] = heap[(i - 1) >> 1];
    heap[i] = [f, c];
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top[1];
  };
  const start = cell(sx, sy);
  let best = start, bestLeft = left(sx, sy);
  cost[start] = 0;
  push(bestLeft, start);
  while (heap.length) {
    const c = pop();
    if (done[c]) continue;
    done[c] = 1;
    const x = c % w, y = (c / w) | 0, d = left(x, y);
    if (d < bestLeft) { best = c; bestLeft = d; }
    if (d <= Math.max(near, 0.5)) { best = c; break; }
    for (const [i, j, length] of AROUND) {
      const nx = x + i, ny = y + j, n = cell(nx, ny);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || done[n] || !openFor(S, map, nx + 0.5, ny + 0.5)) continue;
      if (!leaving && portalAt(map, nx + 0.5, ny + 0.5)) continue;
      if (i && j && !(openFor(S, map, nx + 0.5, y + 0.5) && openFor(S, map, x + 0.5, ny + 0.5))) continue;
      const total = cost[c] + length;
      if (total >= cost[n]) continue;
      cost[n] = total;
      back[n] = c;
      push(total + left(nx, ny), n);
    }
  }
  const path = [];
  for (let c = best; c !== start; c = back[c]) path.push([(c % w) + 0.5, ((c / w) | 0) + 0.5]);
  return path.reverse();
}

/** Where a held arrow key leads: a short way ahead, or right onto the gate that lies there. */
export function ahead(S, dx, dy) {
  const p = S.player, under = portalAt(p.map, p.x, p.y);
  for (const far of [0.6, 1.1, 1.6]) {
    const x = p.x + dx * far, y = p.y + dy * far, gate = portalAt(p.map, x, y);
    if (gate && gate !== under) return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
  }
  return { x: p.x + dx * 1.6, y: p.y + dy * 1.6 };
}

/** Whether a shot or a look gets from a to b. */
export function sees(map, a, b) {
  const steps = Math.ceil(distance(a, b) * 2);
  for (let i = 1; i < steps; i++) if (!isClear(map, a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)) return false;
  return true;
}

function face(a, x, y) {
  const dx = x - a.x, dy = y - a.y;
  if (Math.abs(dx) + Math.abs(dy) < 0.01) return;
  a.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : (dy < 0 ? 2 : 0);
}

/** Along the path at the actor's own speed. */
function walk(S, a, faster = 1) {
  const { speed, bonus } = a.path.length ? derive(S, a) : { speed: 0 };
  if (speed <= 0 || (a.cast && !bonus.freeCast) || S.clock < a.busyUntil || blocked(a) || hasEffect(a, 'root')) {
    if (a.act === 'walk') a.act = 'idle';
    return;
  }
  let left = speed * faster * DT;
  while (left > 0 && a.path.length) {
    const [x, y] = a.path[0], d = Math.hypot(x - a.x, y - a.y);
    face(a, x, y);
    if (d <= left) {
      a.x = x;
      a.y = y;
      a.path.shift();
    } else {
      a.x += ((x - a.x) / d) * left;
      a.y += ((y - a.y) / d) * left;
    }
    left -= d;
  }
  a.act = a.path.length ? 'walk' : 'idle';
}

/** Towards a moving goal: a new path only when the old one has gone stale. */
function goTo(S, a, to, near) {
  const end = a.path.at(-1);
  if (end && Math.hypot(end[0] - to.x, end[1] - to.y) < near + 0.8) return;
  if (S.clock < (a.thinkAt ?? 0)) return;
  a.thinkAt = S.clock + 0.3;
  a.path = findPath(S, a.map, a, to, near);
}

/* ---------------------------------------------------------------- Travel */

/** Moves the player, and the companions who can stand, to another map or place. */
export function moveTo(S, map, x, y) {
  const p = S.player, changed = p.map !== map;
  Object.assign(p, nearestOpen(S, map, x, y), { map, path: [], order: null, target: null, cast: null });
  p.onGate = !!portalAt(map, p.x, p.y); // arriving on a gate must not send him straight back
  if (p.act !== 'dead') p.act = 'idle';
  for (const id of S.party) {
    const c = S.people[id];
    Object.assign(c, beside(S, c), { map, path: [], target: null, cast: null, hidden: false });
  }
  if (!changed) return;
  S.drops = [];
  S.zones = [];
  S.respawns = [];
  S.mobs = [];
  for (const { monster, n } of MAPS[map].spawns ?? []) for (let i = 0; i < n; i++) addMob(S, monster);
  // Whoever was on the way here has arrived by now.
  for (const q of Object.values(S.people)) if (!S.party.includes(q.id) && (q.map === map || q.trip?.map === map)) settle(S, q);
  emit(S, { t: 'map', map });
  if (!S.flags['been:' + map]) {
    S.flags['been:' + map] = 1;
    happen(S, 'explore', { map });
  }
  progress(S, 'reach', map);
}

function throughPortal(S) {
  const p = S.player, gate = portalAt(p.map, p.x, p.y);
  if (!gate) p.onGate = false;
  else if (!p.onGate) moveTo(S, gate.to.map, gate.to.x + 0.5, gate.to.y + 0.5);
}
export const portalAt = (map, x, y) =>
  MAPS[map].portals.find(g => x >= g.x && x < g.x + (g.w ?? 1) && y >= g.y && y < g.y + (g.h ?? 1));

/** The first gate on the shortest way from one map to another. */
const routes = {};
function gateTowards(from, to) {
  const key = from + '>' + to;
  if (key in routes) return routes[key];
  const first = { [from]: null }, queue = [from];
  while (queue.length) {
    const at = queue.shift();
    if (at === to) break;
    for (const gate of MAPS[at].portals) {
      if (gate.to.map in first) continue;
      first[gate.to.map] = first[at] ?? gate;
      queue.push(gate.to.map);
    }
  }
  return (routes[key] = first[to] ?? null);
}

/* ---------------------------------------------------------------- Monsters */

function addMob(S, type) {
  const m = MONSTERS[type], p = S.player, map = p.map, { w, h } = MAPS[map];
  if (m.boss && S.flags['boss:' + type] > S.clock) {
    S.respawns.push({ monster: type, at: S.flags['boss:' + type] });
    return;
  }
  const spawn = MAPS[map].spawns.find(s => s.monster === type);
  // The further from the gate to town, the tougher: strong ones, and above all feral ones, live deep in the map.
  const { lv: [low, high], portals: [gate] } = MAPS[map], strength = clamp((m.lv - low) / (high - low), 0, 1);
  const deep = Math.hypot(w, h) * (strength * 0.3 + (m.mood === 'feral' ? 0.12 : 0));
  for (let tries = 0; tries < 120; tries++) {
    const x = spawn?.x !== undefined ? spawn.x + 0.5 + between(S, -2, 2) : between(S, 1, w - 2) + 0.5;
    const y = spawn?.y !== undefined ? spawn.y + 0.5 + between(S, -2, 2) : between(S, 1, h - 2) + 0.5;
    if (!openFor(S, map, x, y) || Math.hypot(x - p.x, y - p.y) < 9 || (spawn.x === undefined && Math.hypot(x - gate.x, y - gate.y) < deep) || portalAt(map, x, y) || inCamp(map, { x, y })) continue;
    S.mobs.push({
      id: 'm' + S.nextId++, kind: 'mob', type, name: m.name, map, x, y, homeX: x, homeY: y, dir: between(S, 0, 3), hp: m.hp, sp: 0, lv: m.lv,
      stats: { ...m.stats }, effects: [], cast: null, busyUntil: 0, nextHit: 0, cooldowns: {}, target: null, path: [], act: 'idle', angry: false,
    });
    return;
  }
  S.respawns.push({ monster: type, at: S.clock + 5 });
}

/** Camps where folk live: nothing hostile is born there or looks for a fight there. */
const inCamp = (map, a) => (MAPS[map].safe ?? []).some(([x, y, radius]) => Math.hypot(a.x - x, a.y - y) <= radius);

function stepMob(S, m) {
  if (blocked(m)) return;
  const kind = MONSTERS[m.type];
  let foe = m.target && actorById(S, m.target);
  const away = Math.hypot(m.x - m.homeX, m.y - m.homeY);
  if (away > LEASH && !m.homing) { m.homing = true; m.path = []; }
  if (m.homing) {
    // Led too far: it turns round and is whole again, so nothing can be worn down from beyond its leash.
    Object.assign(m, { target: null, angry: false, cast: null, hp: derive(S, m).maxHp });
    if (away > 2) goTo(S, m, { x: m.homeX, y: m.homeY }, 0);
    if (away <= 2 || (!m.path.length && away <= LEASH - 2)) m.homing = false;
    return walk(S, m, 1.3);
  }
  if (!alive(foe) || foe.map !== m.map || !hostile(S, m, foe) || unseen(foe) || (!m.angry && inCamp(m.map, foe))) {
    if (m.target) { m.angry = false; m.path = []; }
    m.target = foe = null;
  }
  if (!foe && S.clock >= (m.lookAt ?? 0)) {
    m.lookAt = S.clock + 0.4;
    if (kind.mood === 'feral' || m.angry) {
      const near = [S.player, ...S.party.map(id => S.people[id])]
        .filter(a => alive(a) && a.map === m.map && !unseen(a) && (m.angry || !inCamp(m.map, a)) && distance(a, m) <= (m.angry ? LEASH : kind.sight) && sees(m.map, m, a))
        .sort((a, b) => distance(a, m) - distance(b, m));
      if (near[0] && away < LEASH - 2) {
        foe = near[0];
        m.target = foe.id;
        m.path = [];
        if (!m.angry) emit(S, { t: 'emote', who: m.id, e: 'anger' });
      }
    }
  }
  if (!foe) {
    if (!m.path.length && chance(S, 1.2)) {
      const x = m.homeX + between(S, -4, 4), y = m.homeY + between(S, -4, 4);
      if (openFor(S, m.map, x, y) && !inCamp(m.map, { x, y })) m.path = findPath(S, m.map, m, { x, y }).slice(0, 14);
    }
    walk(S, m, 0.5);
    return;
  }
  const reach = Math.max(kind.range, 1) + 0.6;
  if (distance(m, foe) <= reach && (kind.range < 3 || sees(m.map, m, foe))) {
    m.path = [];
    if (!m.cast) strike(S, m, foe);
    if (m.act === 'walk') m.act = 'idle';
    return;
  }
  goTo(S, m, foe, distance(m, foe) <= reach ? 1 : reach - 0.6);
  walk(S, m);
}

/** A basic attack when the last one is over, or now and then a monster's skill. */
function strike(S, a, foe) {
  if (S.clock < a.nextHit || S.clock < a.busyUntil || a.cast) return;
  face(a, foe.x, foe.y);
  if (a.kind === 'mob') {
    for (const s of MONSTERS[a.type].skills ?? []) {
      if (!chance(S, s.percent)) continue;
      const target = SKILLS[s.id].target === 'self' ? null : foe.id;
      if (canUse(S, a, s.id, target)) continue;
      startSkill(S, a, s.id, target);
      a.nextHit = S.clock + derive(S, a).delay;
      return;
    }
  }
  const { delay } = derive(S, a);
  a.nextHit = S.clock + delay;
  a.act = 'hit';
  a.hitAt = S.clock;
  const why = attack(S, a, foe);
  if (typeof why === 'string' && a === S.player) { note(S, why, 'bad'); a.order = a.target = null; a.act = 'idle'; }
}

/** Rewards, once for every monster that has fallen, whatever killed it. */
function buryMobs(S) {
  if (S.mobs.every(alive)) return;
  const fallen = S.mobs.filter(m => !alive(m));
  S.mobs = S.mobs.filter(alive);
  for (const m of fallen) {
    const kind = MONSTERS[m.type];
    // Little is learned from what is far below you, as in the old days.
    const worth = a => clamp(1 - (a.lv - kind.lv - 12) * 0.08, 0.1, 1);
    for (const a of [S.player, ...S.party.map(id => S.people[id])]) {
      if (!alive(a)) continue;
      const before = a.lv + a.jobLv;
      gainExp(S, a, Math.ceil(kind.exp * worth(a)), Math.ceil(kind.jobExp * worth(a)));
      if (a !== S.player && a.lv + a.jobLv > before) autoBuild(S, a);
    }
    const loot = kind.drops.filter(d => chance(S, d.percent)).map(d => [d.item, 1]);
    if (kind.card && chance(S, CARD_PERCENT)) loot.push([kind.card, 1]);
    for (const [item, n] of loot) drop(S, item, n, m);
    if (chance(S, 60)) S.coins += between(S, 1, 1 + m.lv);
    if (kind.boss) S.flags['boss:' + m.type] = S.clock + BOSS_RESPAWN;
    S.respawns.push({ monster: m.type, at: S.clock + (kind.boss ? BOSS_RESPAWN : between(S, ...RESPAWN)) });
    S.flags.kills = (S.flags.kills ?? 0) + 1;
    happen(S, 'kill', { monster: m.type, lv: m.lv, boss: !!kind.boss });
    progress(S, 'kill', m.type);
    if (S.player.target === m.id) S.player.target = null;
  }
}

function drop(S, item, n, at) {
  const spot = { x: at.x + rand(S) * 1.6 - 0.8, y: at.y + rand(S) * 1.6 - 0.8 };
  if (!openFor(S, S.player.map, spot.x, spot.y)) Object.assign(spot, { x: at.x, y: at.y });
  const id = 'd' + S.nextId++;
  S.drops.push({ id, item, n, ...spot, until: S.clock + 120 });
  emit(S, { t: 'drop', id });
}

/* ---------------------------------------------------------------- Things: bag, trade, furniture */

export const isGear = item => ITEMS[item].kind === 'gear';

/** Into the bag. Gear is counted piece by piece, because each can be refined. Returns false when it is too heavy. */
export function give(S, item, n = 1, always = false) {
  const { weight, maxWeight } = derive(S, S.player);
  if (!always && weight + (ITEMS[item].weight ?? 0) * n > maxWeight) return false;
  if (isGear(item)) for (let i = 0; i < n; i++) S.gear['g' + S.nextId++] = { item, refine: 0, cards: [] };
  else S.bag[item] = (S.bag[item] ?? 0) + n;
  emit(S, { t: 'pickup', item, n });
  happen(S, 'item', { item, n });
  progress(S, 'bring');
  return true;
}
export function take(S, item, n = 1) {
  if ((S.bag[item] ?? 0) < n) return false;
  S.bag[item] -= n;
  if (!S.bag[item]) delete S.bag[item];
  return true;
}
export const isWorn = (S, uid) => [S.player, ...Object.values(S.people)].some(a => Object.values(a.equip).includes(uid));

/** Percent off or on, from whatever trading skills the player has. */
const trade = (S, key) => derive(S, S.player).bonus[key] ?? 0;
export const buyPrice = (S, item) => Math.max(1, Math.round(ITEMS[item].price * (1 - trade(S, 'discount') / 100)));
export const sellPrice = (S, item) => Math.floor(ITEMS[item].price * 0.5 * (1 + trade(S, 'overcharge') / 100));

export function buy(S, shop, item, n = 1) {
  const cost = buyPrice(S, item) * n;
  if (!SHOPS[shop].sells.includes(item) || !(n > 0)) return 'That is not for sale';
  if (S.coins < cost) return 'Not enough coins';
  if (!give(S, item, n)) return 'Too heavy to carry';
  S.coins -= cost;
  return null;
}
/** `thing` is a gear uid or an item id. */
export function sell(S, thing, n = 1) {
  const piece = S.gear[thing], item = piece?.item ?? thing;
  if (piece ? isWorn(S, thing) : !(n > 0) || !take(S, item, n)) return piece ? 'Take it off first' : 'You have none';
  if (piece) { delete S.gear[thing]; n = 1; }
  S.coins += sellPrice(S, item) * n;
  return null;
}

/** Why a piece of furniture can't stand there, or null. */
export function noRoom(S, item, x, y) {
  const it = ITEMS[item], w = it?.w ?? 1, h = it?.h ?? 1;
  if (S.player.map !== 'home' || it?.kind !== 'furniture') return 'Furniture goes in your home';
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = { x: x + i + 0.5, y: y + j + 0.5 };
    if (!openFor(S, 'home', at.x, at.y) || portalAt('home', at.x, at.y)) return 'There is no room there';
    if (Object.values(S.people).concat(S.player).some(a => a.map === 'home' && distance(a, at) < 0.8)) return 'Someone is standing there';
    if (it.object !== 'rug' && Object.values(PLACES).some(q => q.map === 'home' && q.x === x + i && q.y === y + j)) return 'That is where company sits';
  }
  return null;
}
/** Furniture from the bag onto the floor at home. */
export function place(S, item, x, y, dir = 0) {
  const why = noRoom(S, item, x, y);
  if (why) return why;
  if (!take(S, item)) return 'You have none';
  S.home.furniture.push({ item, x, y, dir });
  // Nothing may be walled in.
  const gate = MAPS.home.portals[0], end = findPath(S, 'home', S.player, { x: gate.x + 0.5, y: gate.y + 0.5 }).at(-1) ?? [S.player.x, S.player.y];
  if (!portalAt('home', ...end)) {
    S.home.furniture.pop();
    S.bag[item] = (S.bag[item] ?? 0) + 1;
    return 'That would block the way out';
  }
  happen(S, 'furnish', { item });
  return null;
}
export function putAway(S, index) {
  const [f] = S.home.furniture.splice(index, 1);
  if (f) S.bag[f.item] = (S.bag[f.item] ?? 0) + 1;
}

/** Everything that can be used on this map, the player's own furniture included. */
export const objectsHere = S => S.player.map !== 'home' ? MAPS[S.player.map].objects
  : [...MAPS.home.objects, ...S.home.furniture.map((f, i) => ({ ...f, type: ITEMS[f.item].object, w: ITEMS[f.item].w ?? 1, h: ITEMS[f.item].h ?? 1, own: i }))];

/* ---------------------------------------------------------------- Quests */

export function questState(S, id) {
  const q = QUESTS[id], mine = S.quests[id];
  if (mine && !mine.done) return isReady(S, id) ? 'ready' : 'active';
  if (mine?.done && !q.repeat) return 'done';
  if ((q.needs ?? []).some(n => !S.quests[n]?.done) || S.player.lv < q.lv) return 'locked';
  return 'open';
}
export function questCount(S, id) {
  const { goal } = QUESTS[id];
  if (goal.bring) return Math.min(goal.n, S.bag[goal.bring] ?? 0);
  if (goal.befriend) return Math.max(0, Math.min(goal.n, Math.floor(relation(S, goal.befriend).friend)));
  return S.quests[id]?.count ?? 0;
}
const isReady = (S, id) => questCount(S, id) >= (QUESTS[id].goal.n ?? 1);

export function acceptQuest(S, id) {
  if (questState(S, id) !== 'open') return false;
  S.quests[id] = { stage: 1, count: 0, done: false };
  if (QUESTS[id].goal.reach === S.player.map) S.quests[id].count = 1;
  note(S, `New quest: ${QUESTS[id].name}`, 'good');
  return true;
}
export function finishQuest(S, id) {
  if (questState(S, id) !== 'ready') return false;
  const { goal, reward, name, giver } = QUESTS[id];
  if (goal.bring) take(S, goal.bring, goal.n);
  S.quests[id].done = true;
  S.coins += reward.coins ?? 0;
  for (const [item, n] of Object.entries(reward.items ?? {})) give(S, item, n, true);
  gainExp(S, S.player, reward.exp ?? 0, reward.jobExp ?? 0);
  note(S, `Quest done: ${name}`, 'good');
  happen(S, 'quest', { quest: id, giver });
  return true;
}
function progress(S, kind, what) {
  for (const [id, mine] of Object.entries(S.quests)) {
    if (mine.done) continue;
    const { goal, name } = QUESTS[id];
    if (goal[kind] === undefined || (what !== undefined && goal[kind] !== what)) continue;
    if (kind === 'kill' || kind === 'reach') mine.count = Math.min(goal.n ?? 1, mine.count + 1);
    if (!mine.told && isReady(S, id)) {
      mine.told = true;
      note(S, `Ready to report: ${name}`, 'good');
    }
  }
}

/* ---------------------------------------------------------------- People's days */

/** Where someone stands at a place: the spot itself, or the nearest one beside it if somebody has it already. */
function spotAt(S, p, place) {
  const at = PLACES[place], spot = { x: at.x + 0.5, y: at.y + 0.5 };
  if (at.hidden) return spot;
  const others = Object.values(S.people).filter(o => o !== p && o.map === at.map && o.place === place && !o.hidden && !S.party.includes(o.id));
  const free = c => others.every(o => distance(o, c) > 0.9) && (at.act === 'sleep' || S.player.map !== at.map || distance(S.player, c) > 0.9);
  return free(spot) ? spot : nearestOpen(S, at.map, spot.x, spot.y, free);
}

/** Puts someone straight where their day has them. */
function settle(S, p) {
  const { place, act } = placeOf(S, p.id), at = PLACES[place];
  Object.assign(p, spotAt(S, p, place), { map: at.map, dir: at.dir ?? 0, place, hidden: !!at.hidden, act: act ?? at.act ?? 'idle', path: [], trip: null, target: null, cast: null });
}

/** Once a minute: whoever should be somewhere else sets off. */
function plan(S, p) {
  const { place, act } = placeOf(S, p.id);
  if (p.place === place && !p.trip) {
    if (!p.path.length && !p.talking) p.act = act ?? PLACES[place].act ?? 'idle';
    return;
  }
  if (p.trip?.place === place) return;
  const to = PLACES[place];
  p.trip = { place, map: to.map, at: S.clock + (p.map === to.map ? 0 : between(S, 15, 45)) };
  p.path = [];
}

function stepPerson(S, p) {
  if (S.party.includes(p.id)) return stepCompanion(S, p);
  const { trip } = p;
  if (!trip || p.talking > S.clock) return;
  if (p.map !== S.player.map) {
    if (S.clock < trip.at) return;
    if (trip.map !== S.player.map) return settle(S, p);
    // Comes in through the gate that leads from where they were.
    const gate = gateTowards(trip.map, p.map);
    const spot = gate ? nearestInside(S, trip.map, gate) : { x: PLACES[trip.place].x + 0.5, y: PLACES[trip.place].y + 0.5 };
    Object.assign(p, spot, { map: trip.map, hidden: false, path: [] });
  }
  p.hidden = false;
  const goal = trip.map === p.map ? PLACES[trip.place] : gateTowards(p.map, trip.map);
  if (!goal) return settle(S, p);
  const to = trip.map === p.map ? spotAt(S, p, trip.place) : { x: goal.x + 0.5, y: goal.y + 0.5 };
  if (distance(p, to) < 1.2 && !p.path.length) {
    if (trip.map === p.map) return settle(S, p);
    Object.assign(p, { map: 'road', hidden: true, path: [] }); // between maps
    trip.at = S.clock + between(S, 10, 30);
    return;
  }
  if (!p.path.length) {
    p.path = findPath(S, p.map, p, to);
    if (!p.path.length) return settle(S, p);
  }
  walk(S, p, 0.7);
}

/** A free cell just inside a gate that isn't the gate itself. */
function nearestInside(S, map, gate) {
  const back = MAPS[gate.to.map].portals.find(g => g.to.map === map);
  return nearestOpen(S, map, (back?.to.x ?? gate.x) + 0.5, (back?.to.y ?? gate.y) + 0.5);
}

/* ---------------------------------------------------------------- Companions */

const HELPFUL = new Set(['heal', 'buff']), HARMFUL = new Set(['attack', 'magic', 'debuff', 'ground']);

function stepCompanion(S, c) {
  const p = S.player;
  if (!alive(c)) {
    // Back on their feet once the fight is over.
    c.downUntil ??= S.clock + 20;
    if (S.clock < c.downUntil || S.mobs.some(m => m.target)) return;
    delete c.downUntil;
    c.hp = Math.ceil(derive(S, c).maxHp * 0.3);
    c.act = 'idle';
    return;
  }
  delete c.downUntil;
  if (c.map !== p.map || distance(c, p) > 22) Object.assign(c, beside(S, c), { map: p.map, path: [], hidden: false });
  if (blocked(c) || c.cast) return;
  if (S.clock >= (c.lookAt ?? 0)) {
    c.lookAt = S.clock + 0.5;
    if (help(S, c)) return;
    // Whatever the player fights, else whatever has gone for one of us. Never something that means no harm.
    const wanted = S.mobs.filter(m => alive(m) && distance(m, p) < 12 && (m.id === p.target || (m.target && inParty(S, actorById(S, m.target)))));
    wanted.sort((a, b) => (b.id === p.target) - (a.id === p.target) || distance(a, c) - distance(b, c));
    c.target = wanted[0]?.id ?? null;
  }
  const foe = c.target && actorById(S, c.target);
  if (alive(foe)) return fight(S, c, foe);
  if (distance(c, p) > FOLLOW) {
    goTo(S, c, p, 1.3);
    walk(S, c, distance(c, p) > 5 ? 1.4 : 1.05);
  } else if (p.act !== 'walk' && [p, ...S.party.slice(0, S.party.indexOf(c.id)).map(id => S.people[id])].some(o => distance(c, o) < 0.6)) {
    goTo(S, c, beside(S, c), 0);
    walk(S, c);
  } else {
    c.path = [];
    if (c.act === 'walk' || c.act === 'hit') c.act = 'idle';
    if (p.act === 'sit') c.act = 'sit'; else if (c.act === 'sit') c.act = 'idle';
  }
}

/** Heals and blessings, the most needed first. */
function help(S, c) {
  if (S.clock < c.busyUntil) return false;
  const friends = [S.player, ...S.party.map(id => S.people[id])];
  const share = a => a.hp / derive(S, a).maxHp;
  for (const id of Object.keys(c.skills)) {
    const s = SKILLS[id];
    if (!HELPFUL.has(s.type) || (s.target !== 'self' && s.target !== 'friend')) continue;
    const down = s.revives && friends.find(a => a !== S.player && !alive(a));
    if (s.revives && !down) continue;
    const who = down || (s.target === 'self' ? c : s.type === 'heal' ? friends.filter(alive).sort((a, b) => share(a) - share(b))[0]
      : friends.find(a => alive(a) && !hasEffect(a, s.effect ?? id)));
    if (!who || (s.type === 'heal' && !down && share(who) > 0.65)) continue;
    // Blessings only matter with a fight on, and half the strength is kept for healing.
    if (s.type === 'buff' && (hasEffect(who, s.effect ?? id) || !S.mobs.some(m => m.target) || c.sp < derive(S, c).maxSp * 0.5)) continue;
    const target = s.target === 'self' ? null : who.id;
    if (canUse(S, c, id, target)) continue;
    startSkill(S, c, id, target);
    return true;
  }
  return false;
}

function fight(S, a, foe) {
  const { range, maxSp } = derive(S, a), far = distance(a, foe);
  if (a.kind === 'person' && a.sp > maxSp * 0.35 && S.clock >= a.busyUntil && S.clock >= (a.trickAt ?? 0) && sees(a.map, a, foe)) {
    a.trickAt = S.clock + 1.5;
    const tricks = Object.keys(a.skills).filter(id => HARMFUL.has(SKILLS[id].type) && (SKILLS[id].target === 'self' ? far <= SKILLS[id].area : SKILLS[id].target !== 'friend'));
    if (tricks.length) {
      const id = pick(S, tricks), target = { ground: { x: foe.x, y: foe.y }, self: null, foe: foe.id }[SKILLS[id].target];
      if (!canUse(S, a, id, target)) {
        a.path = [];
        startSkill(S, a, id, target);
        return;
      }
    }
  }
  // Whoever knows a blow that goes all round steps close enough for it to land.
  const round = a.kind === 'person' && range < 3 ? Object.keys(a.skills).filter(id => HARMFUL.has(SKILLS[id].type) && SKILLS[id].target === 'self').map(id => SKILLS[id].area - 0.1) : [];
  const reach = Math.min(Math.max(range, 1) + 0.6, ...round);
  if (far <= reach && (range < 3 || sees(a.map, a, foe))) {
    a.path = [];
    if (a.act === 'walk') a.act = 'idle';
    strike(S, a, foe);
    return;
  }
  goTo(S, a, foe, range < 3 || distance(a, foe) <= reach ? 1 : reach - 1); // close enough but no clear line: come nearer
  walk(S, a, 1.1);
}

/* ---------------------------------------------------------------- The player */

/**
 * What the player wants: { do: 'walk', x, y } | 'attack' { id } | 'skill' { skill, target } | 'talk' { id } | 'pickup' { id }
 * | 'use' { object, action } | 'open' { object } | 'sit' | 'stop'.
 */
export function order(S, wish) {
  const p = S.player;
  if (!alive(p)) return;
  if (S.life.act) stopAct(S);
  if (wish.do === 'sit') {
    p.order = null;
    p.path = [];
    p.act = p.act === 'sit' ? 'idle' : 'sit';
    return;
  }
  if (p.act === 'sit' || p.act === 'sleep') p.act = 'idle';
  if (wish.do !== 'skill' && wish.do !== 'stop' && hasEffect(p, 'play-dead')) reveal(S, p); // up again
  if (wish.do === 'skill' && p.order) wish.fighting = p.order.do === 'attack' ? p.order.id : p.order.fighting;
  if (wish.do !== 'skill') p.target = wish.do === 'attack' ? wish.id : null;
  p.path = wish.do === 'walk' ? findPath(S, p.map, p, wish) : [];
  p.order = wish.do === 'walk' || wish.do === 'stop' ? null : wish;
}

/** Close enough to a thing with a size. */
function byObject(p, o) {
  const x = clamp(p.x, o.x, o.x + (o.w ?? 1)), y = clamp(p.y, o.y, o.y + (o.h ?? 1));
  return Math.hypot(p.x - x, p.y - y);
}

function stepPlayer(S) {
  const p = S.player, wish = p.order;
  if (S.life.act || blocked(p)) return;
  if (!wish) return walk(S, p);
  const done = () => { p.order = p.target = null; p.path = []; if (p.act === 'walk') p.act = 'idle'; };
  if (wish.do === 'attack') {
    const foe = actorById(S, wish.id);
    if (!alive(foe) || !hostile(S, p, foe)) return done();
    return fight(S, p, foe);
  }
  if (wish.do === 'skill') {
    if (p.cast || S.clock < p.busyUntil) return;
    const s = SKILLS[wish.skill], at = typeof wish.target === 'string' ? actorById(S, wish.target) : wish.target;
    if (typeof wish.target === 'string' && (!at || at.map !== p.map)) return done();
    if (at && at !== p) {
      const reach = (s.range > 0 ? s.range : derive(S, p).range) + 0.6;
      if (distance(p, at) > reach || (reach > 3 && !sees(p.map, p, at))) {
        goTo(S, p, at, reach > 3 && distance(p, at) > reach ? reach - 1 : 1);
        if (!p.path.length && S.clock > (wish.since ??= S.clock) + 1) return done();
        return walk(S, p);
      }
      face(p, at.x, at.y);
    }
    const why = canUse(S, p, wish.skill, wish.target ?? null);
    done();
    if (why) return note(S, why, 'bad');
    startSkill(S, p, wish.skill, wish.target ?? null);
    // Keep fighting what was hit. A caster stays where he is, unless he was already trading blows with it.
    if (typeof wish.target === 'string' && hostile(S, p, at) && alive(at)) {
      const { stays, act } = s.fx(p.skills[wish.skill] ?? 1), quiet = act === 'steal' && wish.fighting !== at.id;
      if (!quiet) p.target = at.id;
      // Nor does he give himself away after a trick that is meant to go unnoticed.
      if (wish.fighting === at.id ? !stays : s.type !== 'magic' && !stays && !quiet) p.order = { do: 'attack', id: at.id };
    }
    return;
  }
  if (wish.do === 'pickup') {
    const d = S.drops.find(o => o.id === wish.id);
    if (!d) return done();
    if (distance(p, d) > REACH) { goTo(S, p, d, 0.6); if (!p.path.length) return done(); return walk(S, p); }
    pickUp(S, d);
    return done();
  }
  if (wish.do === 'talk') {
    const who = S.people[wish.id];
    if (!who || who.map !== p.map || who.hidden) return done();
    if (distance(p, who) > REACH + 0.4) { goTo(S, p, who, 1.4); if (!p.path.length && S.clock >= p.thinkAt) return done(); return walk(S, p); }
    done();
    face(p, who.x, who.y);
    if (who.act !== 'sleep') face(who, p.x, p.y);
    emit(S, { t: 'meet', who: who.id });
    return;
  }
  // 'use' and 'open': a thing on the map
  const o = wish.object, middle = { x: o.x + (o.w ?? 1) / 2, y: o.y + (o.h ?? 1) / 2 };
  if (byObject(p, o) > REACH) {
    if (!p.path.length) {
      if (wish.tried) { note(S, "You can't get there"); return done(); }
      wish.tried = true;
      p.path = findPath(S, p.map, p, middle);
    }
    return walk(S, p);
  }
  done();
  face(p, middle.x, middle.y);
  if (wish.do === 'open') return emit(S, { t: 'object', object: o });
  const why = startAct(S, wish.action, o);
  if (typeof why === 'string') note(S, why, 'bad');
}

function pickUp(S, d) {
  if (!give(S, d.item, d.n)) {
    if (S.clock > (S.flags.heavyAt ?? 0)) { S.flags.heavyAt = S.clock + 8; note(S, 'Too heavy to carry', 'bad'); }
    return;
  }
  S.drops.splice(S.drops.indexOf(d), 1);
}

/** The player has fallen: he wakes in the infirmary, a little poorer in experience. */
function fallen(S) {
  const p = S.player;
  p.downAt ??= S.clock;
  p.path = [];
  p.order = p.cast = null;
  if (S.clock < p.downAt + 4) return;
  delete p.downAt;
  if (p.job !== 'novice') p.exp = Math.floor(p.exp * 0.95);
  p.effects = [];
  p.act = 'idle';
  const bed = PLACES['chapel-infirmary'];
  const { maxHp, maxSp } = derive(S, p);
  p.hp = Math.ceil(maxHp * 0.5);
  p.sp = Math.max(p.sp, Math.ceil(maxSp * 0.3));
  for (const c of S.party.map(id => S.people[id])) if (!alive(c)) {
    Object.assign(c, { hp: 1, act: 'idle' });
    delete c.downUntil;
  }
  moveTo(S, bed.map, bed.x + 0.5, bed.y + 0.5);
  S.clock += 60 * 3;
  putOff(S, 60 * 3);
  note(S, 'You were carried to the infirmary. Three hours have passed.', 'bad');
  happen(S, 'defeat', {});
}

/** Why he can't travel by magic just now, or null. */
export const hunted = S => (S.mobs.some(m => m.target === 'player' && distance(m, S.player) < 6) ? 'Not with something after you' : null);

/** Back to town at once. Returns why not, or null. */
export function warpHome(S) {
  if (hunted(S)) return hunted(S);
  const at = PLACES['square-fountain'];
  moveTo(S, at.map, at.x + 0.5, at.y + 0.5);
  return null;
}
Object.assign(hooks, { cheer, warp: warpHome, feed, sees, isOpen: openFor, give: (S, item) => give(S, item, 1, true) });

/* ---------------------------------------------------------------- One step */

export function step(S) {
  const p = S.player, before = Math.floor(S.clock);
  S.clock = Math.round((S.clock + DT) / DT) * DT;

  for (const a of actorsHere(S)) if (alive(a)) stepCombat(S, a, DT);
  if (S.zones.length) stepZones(S, DT);
  if (alive(p)) {
    stepPlayer(S);
    if (p.act === 'hit' && S.clock > (p.hitAt ?? 0) + 0.45) p.act = 'idle';
    throughPortal(S);
  } else fallen(S);
  for (const m of [...S.mobs]) if (alive(m)) {
    stepMob(S, m);
    if (m.act === 'hit' && S.clock > (m.hitAt ?? 0) + 0.45) m.act = 'idle';
  }
  for (const q of Object.values(S.people)) stepPerson(S, q);
  buryMobs(S);

  for (const d of [...S.drops]) {
    if (S.clock > d.until) S.drops.splice(S.drops.indexOf(d), 1);
    else if (alive(p) && !S.life.act && distance(p, d) < 0.9) pickUp(S, d);
  }
  if (Math.floor(S.clock) === before) return;

  // Once a second, which is a minute in the world.
  for (const r of S.respawns.filter(r => r.at <= S.clock)) {
    S.respawns.splice(S.respawns.indexOf(r), 1);
    addMob(S, r.monster);
  }
  for (const q of Object.values(S.people)) if (!S.party.includes(q.id)) plan(S, q);
  minuteLife(S);
  minuteSocial(S);
}

/** Starts a companion's place at the player's side, and ends it. social.js decides who may. */
export function gather(S, id) {
  const c = S.people[id], p = S.player;
  Object.assign(c, beside(S, c), { map: p.map, hidden: false, trip: null, path: [], act: 'idle' });
  const { maxHp, maxSp } = derive(S, c);
  c.hp = maxHp;
  c.sp = maxSp;
}
export function sendOff(S, id) {
  const c = S.people[id];
  Object.assign(c, { target: null, cast: null, path: [], trip: null, place: null, act: 'idle' });
  c.hp = Math.max(1, c.hp);
}

export { addEffect, day, minutes };
