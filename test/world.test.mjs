/** The world as a whole: the owner's rules, walking, loot, quests, trade, saving, and bots that play for hours. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, alive, actorById, distance, hour } from '../js/state.js';
import * as W from '../js/world.js';
import { MAPS, PLACES, isOpen } from '../js/data/maps.js';
import { MONSTERS } from '../js/data/monsters.js';
import { ITEMS, SHOPS } from '../js/data/items.js';
import { QUESTS } from '../js/data/quests.js';
import { PEOPLE } from '../js/data/people.js';
import { RECIPES, startAct } from '../js/rules/life.js';
import { derive, hurt, raiseStat, useItem, changeClass, addEffect, hasEffect } from '../js/rules/combat.js';

const look = { skin: '#e8b58c', hair: '#5a3a28', hairStyle: 'short', eyes: '#3a5a8a', outfit: 'novice', colour: '#8a9ab0', colour2: '#d8c8a0', extras: [], height: 1 };
const fresh = (seed = 7) => W.newGame({ name: 'Test', look, traits: [], seed });
const run = (S, seconds, each) => { for (let i = 0; i < seconds / DT; i++) { W.step(S); each?.(); S.fx = []; } };
const strong = S => { Object.assign(S.player, { lv: 99, stats: { str: 99, agi: 60, vit: 99, int: 50, dex: 99, luk: 1 } }); S.player.hp = derive(S, S.player).maxHp; };
const outside = Object.values(MAPS).filter(m => m.spawns?.length);

test('a new game starts at home, on open ground, as a man', () => {
  const S = fresh();
  assert.equal(S.player.map, 'home');
  assert.ok(W.openFor(S, 'home', S.player.x, S.player.y));
  assert.equal(S.player.female, false);
  assert.ok(S.player.hp > 0);
});

test('feral monsters attack on sight, calm ones never start it', () => {
  for (const map of outside) {
    const S = fresh();
    W.moveTo(S, map.id, map.portals[0].x, map.portals[0].y);
    strong(S);
    for (const mood of ['feral', 'calm']) {
      const m = S.mobs.find(m => MONSTERS[m.type].mood === mood && !(map.safe ?? []).some(([x, y, r]) => Math.hypot(m.x - x, m.y - y) < r + 3));
      if (!m) continue;
      S.mobs = [m];
      const spot = [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1, 1], [-1, -1]].map(([x, y]) => ({ x: m.x + x, y: m.y + y })).find(p => isOpen(map.id, p.x, p.y) && W.sees(map.id, m, p));
      Object.assign(S.player, spot);
      run(S, 6, () => { S.player.hp = 1e6; });
      if (mood === 'feral') assert.equal(m.target, 'player', `${m.type} should attack`);
      else {
        assert.equal(m.target, null, `${m.type} should leave him alone`);
        assert.ok(!m.angry);
        hurt(S, m, 1, S.player, {});
        if (!alive(m)) continue;
        run(S, 4, () => { S.player.hp = 1e6; });
        assert.ok(m.target === 'player' || !alive(m), `${m.type} should fight back`);
      }
    }
  }
});

test('people are never harmed and never hostile, humanoid monsters included', () => {
  const S = fresh();
  strong(S);
  for (const p of Object.values(S.people)) {
    const hp = p.hp;
    hurt(S, p, 50, S.player, {});
    assert.equal(p.hp, hp, p.id);
    W.order(S, { do: 'attack', id: p.id });
    run(S, 0.2);
    assert.equal(S.player.target, null);
  }
  for (const id of Object.keys(PEOPLE)) assert.ok(!(id in MONSTERS));
});

test('he walks where he is told, never through walls', () => {
  const S = fresh();
  for (const map of ['hollowmere', 'woods', 'mine']) {
    const { w, h, portals } = MAPS[map];
    W.moveTo(S, map, portals[0].x, portals[0].y);
    S.mobs = [];
    for (let i = 0; i < 12; i++) {
      const to = W.nearestOpen(S, map, 2 + (i * 37) % (w - 4), 2 + (i * 53) % (h - 4));
      if (W.portalAt(map, to.x, to.y)) continue;
      W.order(S, { do: 'walk', ...to });
      for (let s = 0; s < 90 && S.player.path.length; s++) run(S, 1, () => { S.mobs = []; assert.ok(isOpen(map, S.player.x, S.player.y), `${map} ${S.player.x},${S.player.y}`); });
      assert.ok(distance(S.player, to) < 0.1, `${map}: ${JSON.stringify(to)}`);
    }
  }
});

test('every gate can be walked through and leads back', () => {
  for (const map of Object.values(MAPS)) for (const g of map.portals) {
    const S = fresh();
    W.moveTo(S, map.id, g.x, g.y);
    S.mobs = [];
    const beside = [];
    for (let y = -2; y < (g.h ?? 1) + 2; y++) for (let x = -2; x < (g.w ?? 1) + 2; x++) {
      const at = { x: g.x + x + 0.5, y: g.y + y + 0.5 };
      if (isOpen(map.id, at.x, at.y) && !W.portalAt(map.id, at.x, at.y)) beside.push(at);
    }
    W.moveTo(S, map.id, beside[0].x, beside[0].y);
    W.order(S, { do: 'walk', x: g.x + (g.w ?? 1) / 2, y: g.y + (g.h ?? 1) / 2 });
    for (let s = 0; s < 40 && S.player.map === map.id; s++) run(S, 0.5, () => { if (S.player.map === map.id) S.mobs = []; });
    assert.equal(S.player.map, g.to.map, `${map.id} -> ${g.to.map}`);
    assert.ok(MAPS[g.to.map].portals.some(b => b.to.map === map.id), `${g.to.map} back to ${map.id}`);
  }
});

test('people live their days: in the right place, on open ground, day and night', () => {
  const S = fresh();
  W.moveTo(S, 'hollowmere', PLACES['square-bench1'].x, PLACES['square-bench1'].y);
  const seen = new Set();
  run(S, 1440 * 2, () => {
    if (Math.round(S.clock / DT) % 400) return;
    for (const p of Object.values(S.people)) if (p.map === 'hollowmere' && !p.hidden) {
      seen.add(p.id);
      assert.ok(isOpen(p.map, p.x, p.y) || PLACES[p.place], `${p.id} at ${p.x},${p.y}`);
    }
    S.player.hp = derive(S, S.player).maxHp;
  });
  assert.ok(seen.size >= 12, `only ${seen.size} people were seen in town`);
});

test('loot, weight, trade and gear', () => {
  const S = fresh();
  const [shop] = Object.keys(SHOPS), item = SHOPS[shop].sells[0];
  S.coins = 0;
  assert.equal(W.buy(S, shop, item), 'Not enough coins');
  S.coins = 1e6;
  assert.equal(W.buy(S, shop, item, 2), null);
  const cost = 1e6 - S.coins;
  assert.ok(cost > 0);
  const thing = W.isGear(item) ? Object.keys(S.gear).at(-1) : item;
  assert.equal(W.sell(S, thing), null);
  assert.ok(S.coins < 1e6, 'selling back never makes money');
  assert.ok(W.buy(S, shop, item, -5), 'no negative amounts');
  for (const it of Object.values(ITEMS)) assert.ok(W.sellPrice(S, it.id) <= W.buyPrice(S, it.id), it.id);
});

test('quests can be taken, done once and paid', () => {
  for (const q of Object.values(QUESTS)) {
    const S = fresh();
    S.player.lv = 99;
    for (const n of q.needs ?? []) S.quests[n] = { stage: 1, count: 0, done: true };
    assert.ok(W.acceptQuest(S, q.id), q.id);
    if (q.goal.bring) W.give(S, q.goal.bring, q.goal.n, true);
    else if (q.goal.befriend) S.social[q.goal.befriend].friend = 100;
    else S.quests[q.id].count = q.goal.n ?? 1;
    assert.equal(W.questState(S, q.id), 'ready', q.id);
    assert.ok(W.finishQuest(S, q.id));
    assert.ok(!W.finishQuest(S, q.id), 'paid only once');
    assert.equal(W.questState(S, q.id), q.repeat ? 'open' : 'done');
  }
});

test('a saved game goes on exactly as the one that was not saved', () => {
  let A = fresh(11);
  const field = MAPS.meadow.portals[0];
  W.moveTo(A, 'meadow', field.x, field.y);
  run(A, 30);
  let B = W.unpack(W.pack(A));
  for (const S of [A, B]) { W.order(S, { do: 'walk', x: 30, y: 30 }); run(S, 60); }
  assert.equal(W.pack(A), W.pack(B));
  assert.throws(() => W.unpack('{}'));
  assert.throws(() => W.unpack('null'));
  const part = JSON.parse(W.pack(A));
  delete part.life;
  assert.throws(() => W.unpack(JSON.stringify(part)));
  assert.throws(() => W.unpack('nonsense'));
});

test('a caster stays where he is after a spell, a swordsman goes on fighting', () => {
  for (const [job, skill, goesOn] of [['mage', 'fire-bolt', false], ['swordsman', 'bash', true]]) {
    const S = fresh(), p = S.player, field = MAPS.meadow.portals[0];
    p.jobLv = 10;
    changeClass(S, p, job);
    p.skills[skill] = 1;
    Object.assign(p, { hp: 500, sp: 500 });
    W.moveTo(S, 'meadow', field.x, field.y);
    const foe = S.mobs[0];
    S.mobs = [foe];
    Object.assign(foe, W.nearestOpen(S, 'meadow', p.x + 1, p.y), { hp: 1e6 });
    W.order(S, { do: 'skill', skill, target: foe.id });
    run(S, 0.2);
    assert.equal(p.order?.do === 'attack', goesOn, job);
    assert.equal(p.target, foe.id);
  }
});

test('with a wall in between, a caster walks round to a clear line', () => {
  const S = fresh(), p = S.player, gate = MAPS.mine.portals[0], cells = [];
  p.jobLv = 10;
  changeClass(S, p, 'mage');
  p.skills['fire-bolt'] = 1;
  W.moveTo(S, 'mine', gate.x, gate.y);
  for (let y = 0; y < MAPS.mine.h; y++) for (let x = 0; x < MAPS.mine.w; x++) if (W.openFor(S, 'mine', x + 0.5, y + 0.5)) cells.push({ x: x + 0.5, y: y + 0.5 });
  let corner;
  for (const a of cells) for (const b of cells) if (!corner && distance(a, b) < 5 && !W.sees('mine', a, b) && W.findPath(S, 'mine', a, b).length > 3 && W.findPath(S, 'mine', a, b).length < 25) corner = [a, b];
  assert.ok(corner, 'the mine has such a corner');
  const foe = S.mobs[0];
  S.mobs = [foe];
  Object.assign(p, corner[0], { path: [], onGate: false });
  Object.assign(foe, corner[1], { hp: 1e7 });
  addEffect(S, foe, 'root', 1000);
  W.order(S, { do: 'skill', skill: 'fire-bolt', target: foe.id });
  let hit = false;
  for (let i = 0; i < 20 / DT && !hit; i++) {
    Object.assign(p, { hp: 30, sp: 50 });
    W.step(S);
    hit = S.fx.some(e => e.t === 'hit' && e.from === 'player');
    S.fx = [];
  }
  assert.ok(hit, `still at ${p.x}, ${p.y}`);
});

test('people never stand on top of each other at the same place', () => {
  const S = fresh();
  for (let quarter = 0; quarter < 96; quarter++) {
    run(S, 15);
    const seen = Object.values(S.people).filter(p => !p.hidden && !p.trip && p.map !== 'road');
    for (const a of seen) for (const b of seen) assert.ok(a.id >= b.id || a.map !== b.map || a.place !== b.place || distance(a, b) > 0.9, `${a.id} and ${b.id} share ${a.place}`);
  }
});

test('falling costs a little and he wakes in the infirmary', () => {
  const S = fresh();
  const field = MAPS.meadow.portals[0];
  W.moveTo(S, 'meadow', field.x, field.y);
  S.player.hp = 0;
  S.player.act = 'dead';
  run(S, 6);
  assert.ok(alive(S.player));
  assert.equal(S.player.map, PLACES['chapel-infirmary'].map);
});

/** Plays like a sensible beginner: hunts what he can handle, sits when hurt, eats, spends his points. */
function beginner(S, seconds, order) {
  const p = S.player, field = MAPS.meadow.portals[0];
  let falls = 0;
  for (let t = 0; t < seconds; t++) {
    if (p.map !== 'meadow') {
      if (p.map === 'chapel') falls++;
      W.moveTo(S, 'meadow', field.x, field.y);
    }
    while (raiseStat(S, p, [...order].sort((a, b) => p.stats[a] - p.stats[b])[0]) === null);
    S.life.needs = { hunger: 80, energy: 80, hygiene: 80, bladder: 80, social: 80, fun: 80 };
    const { maxHp } = derive(S, p);
    if (alive(p) && p.hp < maxHp * 0.35 && S.mobs.some(m => m.target)) useItem(S, 'tonic-red');
    if (S.coins >= 40 && !S.bag['tonic-red']) { S.coins -= 40; W.give(S, 'tonic-red', 1, true); }
    if (!p.order && p.hp > maxHp * (p.act === 'sit' ? 0.9 : 0.6)) {
      const prey = S.mobs.filter(m => MONSTERS[m.type].mood === 'calm' && MONSTERS[m.type].lv <= p.lv).sort((a, b) => distance(a, p) - distance(b, p))[0];
      if (prey) W.order(S, { do: 'attack', id: prey.id });
    } else if (!p.order && p.act !== 'sit') W.order(S, { do: 'sit' });
    run(S, 1);
  }
  return falls;
}

test('a beginner can hunt in the meadow and is ready for a class in about a quarter of an hour', () => {
  const S = fresh(3), p = S.player;
  const falls = beginner(S, 900, ['str', 'dex', 'vit']);
  console.log(`after 15 minutes: level ${p.lv}, job level ${p.jobLv}, ${S.flags.kills} kills, ${falls} falls, ${S.coins} coins`);
  assert.ok(falls <= 6 && p.jobLv >= 7, `job level ${p.jobLv}, ${falls} falls`);
});

test('every gate that can be walked at straight opens to the arrow keys', () => {
  for (const map of Object.values(MAPS)) for (const g of map.portals) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const S = fresh(), x = g.x + Math.floor((g.w ?? 1) / 2) + 0.5, y = g.y + Math.floor((g.h ?? 1) / 2) + 0.5;
    if (![1, 2, 3, 4].every(n => isOpen(map.id, x - dx * n, y - dy * n))) continue;
    W.moveTo(S, map.id, x - dx * 4, y - dy * 4);
    for (let i = 0; i < 80 && S.player.map === map.id; i++) { S.mobs = []; W.order(S, { do: 'walk', ...W.ahead(S, dx, dy) }); run(S, 0.1); }
    assert.equal(S.player.map, g.to.map, `${map.id} -> ${g.to.map}, walking ${dx},${dy}`);
  }
});

test('companions stand beside him and beside each other, on arrival and after a walk', () => {
  const S = fresh(), p = S.player, two = ['tamsin', 'isolde'].map(id => S.people[id]);
  const apart = when => { for (const [a, b] of [[p, two[0]], [p, two[1]], two]) assert.ok(distance(a, b) > 0.55, `${when}: ${distance(a, b)}`); };
  for (const c of two) { S.party.push(c.id); W.gather(S, c.id); }
  apart('joined');
  W.moveTo(S, 'hollowmere', PLACES['square-fountain'].x, PLACES['square-fountain'].y);
  apart('arrived');
  W.order(S, { do: 'walk', x: p.x + 8, y: p.y });
  run(S, 12);
  apart('walked');
});

test('a wedding waits for a man in the infirmary, and nobody else has a date with a husband', () => {
  const S = fresh(), { town } = S.social;
  town.wedding = { who: 'mira', at: S.clock + 20, guests: [], told: true };
  const at = town.wedding.at;
  hurt(S, S.player, 1e9, null);
  assert.ok(!alive(S.player));
  run(S, 6);
  assert.ok(alive(S.player));
  assert.equal(town.wedding.at, at + 180);
  assert.ok(town.wedding.at > S.clock - 60);
});

test('nothing a shop sells whole can be turned into money at the workbench', () => {
  const sold = new Set(Object.values(SHOPS).flatMap(s => s.sells));
  for (const r of RECIPES) {
    if (!Object.keys(r.needs).every(id => sold.has(id))) continue;
    const cost = Object.entries(r.needs).reduce((sum, [id, n]) => sum + ITEMS[id].price * n, 0), gain = ITEMS[r.item].price * 0.5 * r.n - cost;
    assert.ok(gain <= 60, `${r.item}: ${gain} coins each`);
  }
});

test('he wakes before a night in bed goes wrong', () => {
  for (const need of ['hunger', 'bladder']) {
    const S = fresh(), bed = W.objectsHere(S).find(o => o.type === 'bed');
    Object.assign(S.life.needs, { hunger: 60, bladder: 60, energy: 20, [need]: 12 });
    assert.equal(startAct(S, 'sleep', bed), null);
    for (let i = 0; i < 600 && S.life.act; i++) run(S, 1);
    assert.equal(S.life.act, null);
    assert.ok(S.life.needs[need] > 2 && S.life.needs[need] < 9, `${need} ${S.life.needs[need]}`);
    assert.equal(S.player.map, 'home');
  }
});

/** The player on open desert sand, strong enough to stay up, with one monster beside him. */
function duel(type, dx = 1.2) {
  const S = fresh(), p = S.player;
  strong(S);
  const spot = { x: 45.5, y: 32.5 }; // a long open strip of sand, far from the camp
  W.moveTo(S, 'desert', spot.x, spot.y);
  Object.assign(p, spot);
  S.respawns = [];
  const m = S.mobs[0], kind = MONSTERS[type];
  Object.assign(m, { type, name: kind.name, lv: kind.lv, hp: kind.hp, stats: { ...kind.stats }, x: p.x + dx, y: p.y, homeX: p.x + dx, homeY: p.y, target: null, angry: false, path: [], effects: [] });
  S.mobs = [m];
  return { S, p, m };
}

test('a monster led past its leash goes home whole, and cannot be shot from there', () => {
  const { S, p, m } = duel('burrowmaw');
  Object.assign(m, { x: m.homeX + 16.5, hp: 50, target: 'player', angry: true });
  p.x = m.x + 3;
  run(S, 0.2);
  assert.equal(m.hp, derive(S, m).maxHp);
  assert.equal(m.target, null);
  for (let i = 0; i < 30 && m.homing; i++) run(S, 1);
  assert.ok(!m.homing && Math.hypot(m.x - m.homeX, m.y - m.homeY) < 6, 'home again');
});

test('a camp ends the hunt of a feral monster nobody hurt', () => {
  const S = fresh(), p = S.player;
  strong(S);
  const [x, y] = MAPS.desert.safe[0];
  W.moveTo(S, 'desert', x, y);
  const m = S.mobs.find(o => MONSTERS[o.type].mood === 'feral');
  Object.assign(m, { x: p.x + 1.2, y: p.y, homeX: p.x + 1.2, homeY: p.y, target: 'player', angry: false });
  S.mobs = [m];
  const { hp } = p;
  run(S, 5);
  assert.equal(p.hp, hp);
});

test('stealing starts no fight, and too heavy a bag says so', () => {
  const { S, p, m } = duel('cactling');
  p.skills = { steal: 1 };
  p.sp = 50;
  W.order(S, { do: 'skill', skill: 'steal', target: m.id });
  run(S, 6);
  assert.ok(!m.angry && m.hp === MONSTERS.cactling.hp && !p.order);
  const heavy = Object.values(ITEMS).sort((a, b) => b.weight - a.weight)[0].id;
  S.bag[heavy] = 5000;
  const said = [];
  W.order(S, { do: 'attack', id: m.id });
  run(S, 3, () => said.push(...S.fx.map(f => f.text ?? '')));
  assert.ok(said.includes('Too much to carry'));
  assert.equal(p.order, null);
});

test('companions use the blows that go all round them', () => {
  const { S, p, m } = duel('burrowmaw', 2);
  S.party = ['tamsin'];
  W.gather(S, 'tamsin');
  const t = S.people.tamsin;
  Object.assign(t, { lv: 80, skills: { 'burning-arc': 10 }, hp: 1e6, sp: 1e6 });
  t.stats.vit = 99;
  let used = 0;
  W.order(S, { do: 'attack', id: m.id });
  run(S, 30, () => {
    m.hp = MONSTERS.burrowmaw.hp;
    t.hp = t.sp = 5000;
    p.hp = derive(S, p).maxHp;
    used += S.fx.filter(f => f.t === 'skill' && f.skill === 'burning-arc').length;
  });
  assert.ok(used > 0);
});

test('nobody is left lying down after the infirmary, and he wakes beside the nurse, not inside her', () => {
  const S = fresh();
  S.party = ['juniper'];
  W.gather(S, 'juniper');
  while (hour(S) < 8 || hour(S) > 8.5) S.clock += 10;
  hurt(S, S.people.juniper, 1e9, null);
  S.people.juniper.hp = 0;
  S.people.juniper.act = 'dead';
  hurt(S, S.player, 1e9, null);
  run(S, 8);
  assert.ok(alive(S.player));
  assert.notEqual(S.people.juniper.act, 'dead');
  for (const p of Object.values(S.people)) if (p.map === S.player.map && !p.hidden) assert.ok(distance(p, S.player) > 0.5, p.id);
});

test('he gets up from playing dead when he walks', () => {
  const { S, p, m } = duel('cactling', 5);
  p.skills = { 'play-dead': 1 };
  p.sp = 50;
  W.order(S, { do: 'skill', skill: 'play-dead' });
  run(S, 2);
  assert.ok(hasEffect(p, 'play-dead'));
  const { x } = p;
  W.order(S, { do: 'walk', x: p.x - 3, y: p.y });
  run(S, 2);
  assert.ok(!hasEffect(p, 'play-dead') && p.x < x - 1);
});
