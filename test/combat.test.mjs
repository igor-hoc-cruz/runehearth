/** Classes, skills and fighting. Uses its own monsters and gear (ids starting with t-), so changes in content never break it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, alive, distance } from '../js/state.js';
import { CLASSES } from '../js/data/classes.js';
import { ITEMS } from '../js/data/items.js';
import { MONSTERS } from '../js/data/monsters.js';
import { SKILLS } from '../js/data/skills.js';
import * as C from '../js/rules/combat.js';

/* ---------------------------------------------------------------- A small world of its own */

const beast = (id, more = {}) => {
  MONSTERS[id] = {
    id, name: id, mood: 'calm', lv: 10, hp: 5000, atk: [20, 30], matk: 30, def: 10, mdef: 5, stats: { str: 5, agi: 5, vit: 10, int: 0, dex: 10, luk: 0 },
    element: 'neutral', elementLv: 1, size: 'medium', race: 'beast', range: 1.5, speed: 2, attackDelay: 1.5, exp: 50, jobExp: 30, sight: 6, boss: false, social: false,
    skills: Object.keys(SKILLS).filter(s => s.startsWith('mob-')).map(s => ({ id: s, lv: 10, percent: 0 })),
    drops: [{ item: 't-fur', percent: 50 }, { item: 't-card', percent: 1 }], card: 't-card', look: {}, text: '', ...more,
  };
};
beast('t-boar');
beast('t-kin', { social: true });
beast('t-boss', { boss: true, hp: 90000 });
beast('t-ghoul', { race: 'undead', element: 'undead' });
beast('t-fish', { element: 'water' });
beast('t-giant', { size: 'large' });
const thing = (id, kind, more = {}) => { ITEMS[id] = { id, name: id, kind, price: 1, weight: 1, text: '', look: {}, ...more }; };
thing('t-fur', 'loot');
thing('t-card', 'card', { fits: 'weapon', bonus: { atk: 20, vsRace: { beast: 20 } } });
thing('t-tonic', 'use', { use: { hp: 50, sp: 10, cure: ['poison'], buff: { id: 'might', seconds: 60, power: 10 }, need: { hunger: 5 } } });
thing('t-arrow', 'ammo', { atk: 10, element: 'fire' });
thing('t-plain', 'ammo', { atk: 5, element: 'neutral' });
thing('t-rock', 'loot', { weight: 1000 });
thing('ore-rough', 'material');
thing('ore-fine', 'material');
for (const weapon of Object.keys(C.SIZE_TABLE)) thing('t-' + weapon, 'gear', { slot: 'weapon', weapon, atk: 100, matk: 0, weaponLv: 2, lv: 1, jobs: null, slots: 2, range: weapon === 'bow' ? 6 : 1.8, element: 'neutral', bonus: {} });
thing('t-shield', 'gear', { slot: 'shield', def: 3, lv: 1, jobs: null, slots: 0 });
thing('t-mail', 'gear', { slot: 'armour', def: 5, lv: 1, jobs: ['swordsman'], slots: 0 });

const actor = (id, kind, job = 'novice') => ({
  id, kind, name: id, map: 'field', x: 10, y: 10, dir: 0, hp: 1, sp: 1, lv: 1, stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }, effects: [], cast: null,
  busyUntil: 0, nextHit: 0, cooldowns: {}, target: null, path: [], act: 'idle', job, jobLv: 1, exp: 0, jobExp: 0, statPoints: 0, skillPoints: 0, skills: {}, equip: {}, look: {}, female: kind === 'person',
});
function world({ job, lv = 50, stats = {}, seed = 5, weapon } = {}) {
  const S = { v: 1, seed, clock: 100, nextId: 1, player: actor('player', 'player', job), people: {}, mobs: [], party: ['ally'], bag: {}, gear: {}, coins: 0,
    drops: [], zones: [], quests: {}, flags: {}, home: { furniture: [] }, life: {}, social: {}, fx: [] };
  S.people.ally = Object.assign(actor('ally', 'person', 'acolyte'), { lv, x: 11, y: 10 });
  S.people.villager = Object.assign(actor('villager', 'person'), { lv, x: 10, y: 11 });
  Object.assign(S.player, { lv });
  Object.assign(S.player.stats, stats);
  if (weapon) hold(S, weapon);
  for (const a of [S.player, ...Object.values(S.people)]) full(S, a);
  return S;
}
function full(S, a) { const d = C.derive(S, a); a.hp = d.maxHp; a.sp = d.maxSp; }
function hold(S, weapon) {
  const uid = 'g' + S.nextId++;
  S.gear[uid] = { item: 't-' + weapon, refine: 0, cards: [] };
  S.player.equip.weapon = uid;
  return uid;
}
function spawn(S, type = 't-boar', x = 11.2, y = 10.5) {
  const m = MONSTERS[type];
  const mob = { id: 'm' + S.nextId++, kind: 'mob', type, name: type, map: 'field', x, y, dir: 0, hp: m.hp, sp: 0, lv: m.lv, stats: { ...m.stats }, effects: [], cast: null,
    busyUntil: 0, nextHit: 0, cooldowns: {}, target: null, path: [], act: 'idle', angry: false, homeX: x, homeY: y };
  S.mobs.push(mob);
  return mob;
}
function run(S, seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    S.clock = Math.round((S.clock + DT) / DT) * DT;
    for (const a of [S.player, ...Object.values(S.people), ...S.mobs]) if (alive(a)) C.stepCombat(S, a, DT);
    C.stepZones(S, DT);
  }
}
const near = (value, wanted, by = 1e-9) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not ${wanted}`);
const plain = S => assert.deepEqual(JSON.parse(JSON.stringify(S)), S, 'S must stay plain JSON');

/* ---------------------------------------------------------------- Formulas */

test('status attack, magic attack, hit, flee and speed follow the old formulas', () => {
  const S = world({ job: 'swordsman', lv: 50, stats: { str: 55, agi: 30, vit: 40, int: 21, dex: 25, luk: 15 } });
  let d = C.derive(S, S.player);
  assert.equal(d.statusAtk, 55 + 25 + 5 + 3);                 // STR + (STR/10)^2 + DEX/5 + LUK/5
  assert.deepEqual(d.matk, [21 + 9, 21 + 16]);
  assert.equal(d.hit, 75);
  assert.equal(d.flee, 80);
  assert.equal(d.softDef, 32);
  assert.equal(d.softMdef, 41);
  near(d.crit, 1 + 4.5);
  assert.equal(d.maxHp, Math.floor((35 + 20 * 50 + 0.8 * 1274) * 1.4));
  assert.equal(d.maxSp, Math.floor((16 + 2.6 * 50) * 1.21));
  assert.equal(d.maxWeight, 2000 + 30 * 55);
  near(d.delay, 0.8 * (1 - 30 / 250 - 25 / 1000));
  hold(S, 'sword');
  d = C.derive(S, S.player);
  near(d.delay, 1.1 * (1 - 0.12 - 0.025));
  assert.deepEqual(d.weaponAtk, [30, 100]);                   // DEX x (0.8 + 0.2 x weapon level) up to the weapon's own
});

test('a bow swaps STR and DEX, and uses up the arrow on the string', () => {
  const S = world({ job: 'archer', weapon: 'bow', stats: { str: 25, dex: 55, luk: 15 } });
  const m = spawn(S, 't-boar', 14, 10);
  assert.equal(C.derive(S, S.player).statusAtk, 55 + 25 + 5 + 3);
  assert.equal(C.derive(S, S.player).element, 'neutral');
  S.bag['t-arrow'] = 2;
  assert.equal(C.derive(S, S.player).element, 'fire');
  assert.equal(C.derive(S, S.player).weaponAtk[1], 110);
  assert.equal(C.attack(S, S.player, m), null);
  assert.equal(S.bag['t-arrow'], 1);
  C.useItem(S, 't-arrow');                                    // chosen on purpose
  C.useItem(S, 't-arrow');                                    // and put away
  assert.equal(C.derive(S, S.player).ammo, null);
  // A plain arrow leaves the bow its own element, and a blessing outdoes both.
  ITEMS['t-bow'].element = 'wind';
  S.bag['t-plain'] = 5;
  C.useItem(S, 't-plain');
  assert.equal(C.derive(S, S.player).element, 'wind');
  C.addEffect(S, S.player, 'holy-oil', 50, 1, S.player);
  assert.equal(C.derive(S, S.player).element, 'holy');
  ITEMS['t-bow'].element = 'neutral';
});

test('casting gets shorter with DEX and takes no time at 150', () => {
  const S = world({ job: 'mage', stats: { dex: 75 } });
  S.player.skills['fire-bolt'] = 10;
  near(C.castTime(S, S.player, 'fire-bolt'), SKILLS['fire-bolt'].cast(10) / 2);
  S.player.stats.dex = 150;
  assert.equal(C.castTime(S, S.player, 'fire-bolt'), 0);
});

test('hit chance is 80 + hit - flee, between 5 and 95, and drops off when a dodger is surrounded', () => {
  const S = world({ lv: 10, stats: { dex: 10, agi: 60 } });
  const m = spawn(S);
  S.player.stats.dex = 10;
  assert.equal(C.hitChance(S, S.player, m), 80 + 20 - 15);
  assert.equal(C.hitChance(S, m, S.player), 80 + 20 - 70);
  for (let i = 0; i < 3; i++) spawn(S);
  for (const x of S.mobs) x.target = 'player';
  assert.equal(C.hitChance(S, m, S.player), 80 + 20 - Math.floor(70 * 0.8)); // four of them: two too many
  S.player.stats.agi = 500;
  assert.equal(C.hitChance(S, m, S.player), 5);
  S.player.stats.dex = 500;
  assert.equal(C.hitChance(S, S.player, m), 95);
});

test('elements: the table, its levels, and food for what is weak', () => {
  assert.equal(C.elementPercent('fire', 'earth', 1), 150);
  assert.equal(C.elementPercent('wind', 'water', 3), 200);
  assert.equal(C.elementPercent('neutral', 'ghost', 1), 25);
  assert.equal(C.elementPercent('holy', 'undead', 4), 200);
  assert.equal(C.elementPercent('water', 'water', 4), -50);
  for (const level of C.ELEMENT_TABLE) { assert.equal(level.length, 10); for (const row of level) assert.equal(row.length, 10); }
  const S = world({ job: 'mage', stats: { int: 50, dex: 1 } });
  S.player.skills['fire-bolt'] = 1;
  const hitFor = type => { S.mobs = []; const m = spawn(S, type); S.player.sp = 99; S.player.cooldowns = {}; S.player.busyUntil = 0; S.clock += 5; assert.equal(C.startSkill(S, S.player, 'fire-bolt', m.id), null); run(S, 1.5); return m.id && MONSTERS[type].hp - m.hp; };
  const plainHit = hitFor('t-boar'), wet = hitFor('t-fish');
  assert.ok(wet > 0 && wet < plainHit * 0.75, `${wet} against ${plainHit}`);
});

test('defence takes a percent and then a flat part; a big target blunts a dagger; criticals ignore defence', () => {
  const S = world({ stats: { str: 50, dex: 99, luk: 0 }, lv: 99, job: 'thief', weapon: 'dagger' });
  S.player.stats.luk = 0;
  const one = type => { S.mobs = []; const m = spawn(S, type); S.fx = []; while (m.hp === MONSTERS[type].hp) C.attack(S, S.player, m); return S.fx.findLast(e => e.t === 'hit'); };
  const status = 50 + 25 + 19;
  const boar = one('t-boar'), giant = one('t-giant');
  assert.equal(boar.crit, false);
  near(boar.n, (status + 75) * 0.9 - 10, 1.5);                // dagger on medium 75%, roll 99-100, armour 10%, VIT 10
  near(giant.n, (status + 50) * 0.9 - 10, 1.5);               // dagger on large 50%
  S.player.stats.luk = 400;
  const lucky = one('t-boar');
  assert.equal(lucky.crit, true);
  near(lucky.n, (50 + 25 + 19 + 80 + 75) * 1.4, 1);
});

test('stat costs and points', () => {
  assert.deepEqual([1, 10, 11, 20, 21, 98].map(C.statCost), [2, 2, 3, 3, 4, 11]);
  assert.equal(C.statPointsFor(1), 3);
  assert.equal(C.statPointsFor(50), 13);
  assert.equal(C.statPointsAt(1), 48);
  const S = world();
  S.player.statPoints = 3;
  assert.equal(C.raiseStat(S, S.player, 'str'), null);
  assert.equal(S.player.stats.str, 2);
  assert.match(C.raiseStat(S, S.player, 'str'), /points/);
});

test('weight: no rest above half, no fighting above nine tenths', () => {
  const S = world({ stats: { str: 1 } });
  const m = spawn(S);
  S.player.hp = 1;
  run(S, 13);
  const rested = S.player.hp;
  assert.ok(rested > 1);
  S.bag['t-rock'] = 1; // 1000 of 2030
  run(S, 0.05);
  S.bag['t-fur'] = 100;
  run(S, 13);
  assert.equal(S.player.hp, rested);
  assert.equal(C.attack(S, S.player, m), null);
  S.bag['t-fur'] = 900;
  assert.match(C.attack(S, S.player, m), /carry/);
});

test('sitting restores nearly everything in 15 to 25 seconds, standing takes minutes', () => {
  for (const job of ['mage', 'swordsman', 'knight']) for (const lv of [15, 50, 90]) {
    const after = (act, seconds) => { const S = world({ job, lv }); Object.assign(S.player, { act, hp: 1, sp: 0 }); run(S, seconds); const d = C.derive(S, S.player); return [S.player.hp / d.maxHp, S.player.sp / d.maxSp]; };
    assert.ok(Math.min(...after('sit', 25)) > 0.85, `${job} ${lv} sitting: ${after('sit', 25)}`);
    assert.ok(Math.max(...after('idle', 25)) < 0.5, `${job} ${lv} standing: ${after('idle', 25)}`);
  }
});

test('monsters far above their prey hit harder, others do not', () => {
  const taken = gap => { const S = world({ lv: 40 }), m = spawn(S, 't-kin'); m.lv = 40 + gap; let sum = 0; for (let i = 0; i < 400; i++) { full(S, S.player); const hp = S.player.hp; m.nextHit = m.busyUntil = 0; C.attack(S, m, S.player); sum += hp - S.player.hp; } return sum; };
  near(taken(3) / taken(0), 1, 0.05); // only the few more hits its level brings
  assert.ok(taken(10) > taken(3) * 1.25);
});

/* ---------------------------------------------------------------- Who may be hurt */

test('a calm monster gets angry when hurt, missed or provoked, and its kin with it', () => {
  for (const how of ['hurt', 'attack', 'provoke']) {
    const S = world({ job: 'swordsman', weapon: 'sword' });
    const m = spawn(S, 't-kin'), kin = spawn(S, 't-kin', 13, 13), other = spawn(S, 't-boar', 13, 12), distant = spawn(S, 't-kin', 40, 40);
    run(S, 1);
    assert.equal(m.angry, false, 'left alone it does nothing');
    if (how === 'hurt') C.hurt(S, m, 1, S.player);
    if (how === 'attack') C.attack(S, S.player, m);
    if (how === 'provoke') { S.player.skills.provoke = 1; assert.equal(C.startSkill(S, S.player, 'provoke', m.id), null); C.addEffect(S, m, 'provoke', 10, 1, S.player); }
    assert.ok(m.angry && m.target === 'player', how);
    assert.ok(kin.angry && !other.angry && !distant.angry, how);
  }
});

test('nothing ever harms someone outside the party, or a companion by another\'s hand', () => {
  const S = world({ job: 'swordsman', weapon: 'sword' }), { ally, villager } = S.people, m = spawn(S);
  const before = [villager.hp, ally.hp, S.player.hp];
  for (const from of [S.player, ally, m, null]) {
    assert.equal(C.hurt(S, villager, 50, from), 0);
    for (const bad of ['stun', 'poison', 'curse', 'heavy-step']) assert.equal(C.addEffect(S, villager, bad, 10, 1, from), false);
  }
  assert.equal(C.hurt(S, ally, 50, S.player), 0);
  assert.equal(C.hurt(S, S.player, 50, ally), 0);
  assert.equal(C.hurt(S, m, 50, villager), 0);
  assert.match(C.attack(S, S.player, villager), /enemy/);
  assert.match(C.attack(S, S.player, ally), /enemy/);
  S.player.skills.bash = 1;
  assert.match(C.canUse(S, S.player, 'bash', 'villager'), /enemy/);
  assert.deepEqual([villager.hp, ally.hp, S.player.hp], before);
  assert.ok(C.hurt(S, ally, 5, m) > 0, 'monsters do hurt companions');
  // And ground skills pass over them.
  Object.assign(S.player, { job: 'wizard' });
  S.player.skills = { 'meteor-rain': 10, thunderstorm: 10 };
  S.player.stats.dex = 150;
  full(S, S.player); S.player.sp = 999;
  assert.equal(C.startSkill(S, S.player, 'meteor-rain', { x: villager.x, y: villager.y }), null);
  const calm = [villager.hp, ally.hp];
  run(S, 6);
  assert.ok(villager.hp >= calm[0] && ally.hp >= calm[1]);
});

/* ---------------------------------------------------------------- Every skill */

test('every class has a full tree that can be learned, and every text tells its numbers', () => {
  const count = {};
  for (const k of Object.values(SKILLS)) {
    count[k.job] = (count[k.job] ?? 0) + 1;
    for (const [need, lv] of Object.entries(k.needs)) {
      assert.ok(SKILLS[need] && SKILLS[need].max >= lv, `${k.id} needs ${need} ${lv}`);
      assert.ok(C.lineage(k.job).includes(SKILLS[need].job), `${k.id} needs a skill of another class`);
      if (SKILLS[need].job === k.job) assert.ok(SKILLS[need].row <= k.row, `${k.id} sits above ${need}`);
    }
    for (let lv = 1; lv <= k.max; lv++) {
      const text = k.text(lv);
      assert.ok(text.length > 20 && !/undefined|NaN|null|\[object|\u2014|\d\.\d{3}/.test(text), `${k.id} ${lv}: ${text}`);
      for (const n of [k.sp(lv), k.cast(lv), k.delay(lv), k.cooldown(lv)]) assert.ok(n >= 0, `${k.id} ${lv} costs ${n}`);
    }
  }
  const cells = Object.values(SKILLS).filter(k => k.job !== 'monster').map(k => `${k.job} ${k.row},${k.col}`);
  assert.equal(new Set(cells).size, cells.length, 'two skills share a place in a tree');
  for (const c of Object.values(CLASSES)) {
    const [low, high] = [[3, 3], [8, 11], [10, 14]][c.tier];
    assert.ok(count[c.id] >= low && count[c.id] <= high, `${c.id} has ${count[c.id]}`);
    assert.ok(c.weapons.every(w => c.delay[w] > 0), `${c.id} lacks a delay`);
  }
  for (const id of 'bite poison stun fire ice bolt quake heal roar curse'.split(' ')) assert.ok(SKILLS['mob-' + id]);
});

test('texts say what the code does, for a sample worked out by hand', () => {
  assert.match(SKILLS.bash.text(10), /430% weapon damage/);
  assert.match(SKILLS.heal.text(10), /7\.8 x INT \+ 7\.8 x level HP/);
  const S = world({ job: 'acolyte', lv: 40, stats: { int: 60 } });
  S.player.skills.heal = 10;
  S.people.ally.hp = 1;
  full(S, S.player); S.player.sp = 200;
  assert.equal(C.startSkill(S, S.player, 'heal', 'ally'), null);
  const event = S.fx.find(e => e.t === 'heal' && e.at === 'ally');
  assert.equal(event.n, Math.min(780, C.derive(S, S.people.ally).maxHp - 1));
  // Bash 10 is 430% of a plain blow before defence.
  const T = world({ job: 'swordsman', weapon: 'sword', lv: 99, stats: { str: 60, dex: 99 } }), m = spawn(T);
  T.player.skills.bash = 10;
  C.startSkill(T, T.player, 'bash', m.id);
  near(5000 - m.hp, (60 + 36 + 19 + 100) * 4.3 * 0.9 - 10, 4);
});

/** Learns a skill by its tree, as a player would, and returns the state ready to use it. */
function learned(id, seed) {
  const k = SKILLS[id], S = world({ job: k.job, lv: 90, stats: { str: 60, agi: 40, vit: 60, int: 80, dex: 80, luk: 30 }, seed }), p = S.player;
  const weapon = (k.weapons ?? k.fx(1).when ?? [])[0] ?? ['bow', 'dagger', 'mace'].find(w => CLASSES[k.job].weapons.includes(w));
  if (weapon !== 'fist') hold(S, weapon);
  if (k.fx(1).shield) { S.gear.s = { item: 't-shield', refine: 0, cards: [] }; p.equip.shield = 's'; }
  p.skillPoints = 200;
  const learn = (skill, lv) => {
    for (const [need, n] of Object.entries(SKILLS[skill].needs)) learn(need, n);
    while ((p.skills[skill] ?? 0) < lv) assert.equal(C.learnSkill(S, p, skill), null, `${skill} for ${id}`);
  };
  for (const [need, n] of Object.entries(k.needs)) learn(need, n);
  return { S, p, learn };
}

test('every passive skill changes what its owner is worth', () => {
  for (const k of Object.values(SKILLS).filter(k => k.type === 'passive')) {
    const { S, p, learn } = learned(k.id);
    if (k.fx(1).below) p.hp = 1;
    if (k.id === 'dual-blades') hold(S, 'dagger');
    const before = JSON.stringify(C.derive(S, p));
    learn(k.id, k.max);
    assert.notEqual(JSON.stringify(C.derive(S, p)), before, k.id);
    assert.match(C.canUse(S, p, k.id), /Always/);
  }
});

/** What a skill's fx promises, each with a way to see that it came true. Everything named here has to happen, not just anything. */
function promises(k, { S, p, ally, m }, before) {
  const f = k.fx(k.max), z = f.zone ?? {}, out = {}, has = (a, id) => C.hasEffect(a, id);
  const to = { friend: ally, self: p }[k.target] ?? m;
  for (const from of [f, z]) {
    for (const kind of ['hit', 'magic', 'misc']) if (from[kind]) out[kind] = () => m.hp < before.foe;
    for (const i of from.inflict ?? []) if (i.percent > 0) out[i.id] = () => S.fx.some(e => e.t === 'effect' && e.at === m.id && e.id === i.id);
    if (from.push && !(from === f && f.act)) out.push = () => distance(m, before.at) > 0.5;
    if (from.heal) out.heal = () => S.fx.some(e => e.t === 'heal' && e.n > 0);
  }
  if (f.debuff) out.debuff = () => has(m, k.id);
  if (f.revive) out.revive = () => alive(ally) && ally.hp === Math.round(C.derive(S, ally).maxHp * f.revive / 100);
  if (f.cure) out.cure = () => !has(ally, f.cure[0]);
  if (f.sp) out.sp = () => ally.sp > 1;
  if (f.buff) out.buff = () => has(to, k.id);
  if (f.party) out.party = () => has(ally, k.id) && has(p, k.id);
  if (f.unseen) out.unseen = () => C.unseen(p) && m.target === null;
  if (z.buff) out.zoneBuff = () => has(z.foes ? m : p, k.id);
  if (z.wall) out.wall = () => distance(m, before.zone) >= before.zone.area - 0.01;
  if (z.guard) out.guard = () => before.guarded();
  if (f.cheer) out.cheer = () => before.cheered === f.cheer;
  const acts = {
    steal: () => S.bag['t-fur'] === 1 && m.robbed && !m.angry, mug: () => S.coins === 1000 + f.coins2 + 2 * m.lv, breakSpell: () => m.cast === null && S.fx.some(e => e.t === 'heal' && e.sp > 0),
    dispel: () => !has(m, 'mob-roar'), banish: () => !alive(m), charge: () => p.x > before.me.x + 1, behind: () => p.y < m.y - 0.5 || distance(m, before.at) > 0.01, blink: () => p.y > before.me.y + 3.9,
    backslide: () => Math.abs(p.y - before.me.y + 5) < 0.01, vanish: () => m.target === null, absorb: () => S.fx.some(e => e.t === 'heal' && e.sp === 5 * f.each), warp: () => before.warped,
  };
  if (f.act) out[f.act] = acts[f.act];
  return out;
}

test('every active skill can be learned, used on a fitting target, and does all it promises', () => {
  for (const k of Object.values(SKILLS).filter(k => k.type !== 'passive' && k.job !== 'monster')) {
    let open = null;
    // Some are matters of luck; within forty tries every promise has to have come true at least once.
    for (let seed = 1; seed <= 40 && !(open && open.size === 0); seed++) {
      const { S, p, learn } = learned(k.id, seed * 977), { ally } = S.people, f = k.fx(k.max), before = {};
      learn(k.id, k.max);
      C.hooks.warp = () => { before.warped = true; return null; };
      C.hooks.cheer = (_, id, power) => { before.cheered = id === 'ally' && power; };
      const m = spawn(S, f.undead || f.zone?.vs ? 't-ghoul' : 't-boar', p.x + (k.target === 'foe' && (k.range ?? 1) > 3 ? 3 : 1), p.y);
      // What the skill asks for.
      S.coins = 1000 + (f.coins ?? 0);
      full(S, p);
      p.sp = 2000;
      p.hp = Math.ceil(p.hp * 0.6);
      ally.hp = 10; ally.sp = 1;
      m.target = f.behind ? 'ally' : 'player';
      if (f.combo) C.addEffect(S, p, f.combo, 5, 1, p);
      if (f.with) C.addEffect(S, p, f.with, 50, 1, p);
      if (f.spheres || f.spheresUpTo || f.act === 'absorb') { C.addEffect(S, p, 'call-spirits', 99, 5, p); p.sp = 200; }
      if (f.poisoned) C.addEffect(S, m, 'poison', 50, 1, p);
      if (f.falcon) assert.equal(C.startSkill(S, p, 'falconry'), null);
      if (f.hidden) C.addEffect(S, p, 'hide', 50, 1, p);
      if (f.cure) C.addEffect(S, ally, f.cure[0], 50, 1, m);
      if (f.revive) C.hurt(S, ally, 1e6, m);
      if (f.act === 'dispel') C.addEffect(S, m, 'mob-roar', 50, 1, m);
      if (f.act === 'breakSpell') { p.sp = 50; assert.equal(C.startSkill(S, m, 'mob-quake'), null); m.cast.end += 99; }
      if (f.act === 'steal') m.angry = false;
      p.cooldowns = {};
      p.busyUntil = 0;
      S.fx = [];
      const target = { foe: m.id, friend: 'ally', self: null, ground: k.id === 'blink-step' ? { x: p.x, y: p.y + 4 } : { x: m.x, y: m.y } }[k.target];
      Object.assign(before, { foe: m.hp, at: { x: m.x, y: m.y }, me: { x: p.x, y: p.y } });
      before.guarded = () => {
        const kind = f.zone.guard, zone = S.zones.find(z => z.skill === k.id);
        Object.assign(p, { x: zone.x, y: zone.y });
        const { range } = MONSTERS[m.type];
        MONSTERS[m.type].range = kind === 'ranged' ? 6 : range;
        const through = Array.from({ length: 8 }, () => {
          if (kind === 'magic') { m.cooldowns = {}; return C.canUse(S, m, 'mob-bolt', 'player') === null; }
          const hp = p.hp; assert.equal(C.attack(S, m, p), null); return p.hp < hp;
        });
        MONSTERS[m.type].range = range;
        return through.every(t => !t);
      };
      const sp = p.sp;
      assert.equal(C.startSkill(S, p, k.id, target), null, k.id);
      assert.ok(k.sp(k.max) === 0 || p.sp < sp || f.act === 'breakSpell', `${k.id} costs nothing`);
      run(S, C.castTime(S, p, k.id) + 0.1);
      const zone = S.zones.find(z => z.skill === k.id);
      if (zone) { before.zone = { ...zone }; if (f.zone.every) run(S, 2.5); }
      const kept = promises(k, { S, p, ally, m }, before);
      open ??= new Set(Object.keys(kept));
      assert.ok(Object.keys(kept).length, `${k.id} promises nothing`);
      for (const name of [...open]) if (kept[name]()) open.delete(name);
      plain(S);
    }
    assert.equal(open.size, 0, `${k.id} never did: ${[...open]}`);
  }
});

test('every monster skill works against the party', () => {
  for (const k of Object.values(SKILLS).filter(k => k.job === 'monster')) {
    let changed = false;
    for (let seed = 1; seed <= 20 && !changed; seed++) {
      const S = world({ seed: seed * 31, stats: { vit: 50 } }), m = spawn(S);
      m.hp -= 2000;
      const look = () => JSON.stringify([S.player.hp, S.player.effects.length, m.hp, m.effects.length]), before = look();
      assert.equal(C.startSkill(S, m, k.id, k.target === 'self' ? null : 'player'), null, k.id);
      run(S, k.cast(10) + 0.1);
      changed = look() !== before;
    }
    assert.ok(changed, k.id);
  }
});

/* ---------------------------------------------------------------- Casting and effects */

test('damage breaks a spell in its first third, unless the caster stands fast', () => {
  const S = world({ job: 'mage', stats: { int: 50 } }), m = spawn(S);
  S.player.skills = { 'fire-bolt': 5 };
  S.player.sp = 200;
  C.startSkill(S, S.player, 'fire-bolt', m.id);
  assert.equal(S.player.act, 'cast');
  assert.match(C.canUse(S, S.player, 'fire-bolt', m.id), /casting/);
  C.hurt(S, S.player, 1, m);
  assert.equal(S.player.cast, null);
  run(S, 5);
  assert.equal(m.hp, 5000);
  C.startSkill(S, S.player, 'fire-bolt', m.id);
  run(S, (S.player.cast.end - S.clock) / 2);
  C.hurt(S, S.player, 1, m);
  assert.ok(S.player.cast, 'halfway through it holds');
  run(S, 5);
  assert.ok(m.hp < 5000);
  m.hp = 5000;
  C.addEffect(S, S.player, 'stand-fast', 30, 1, S.player);
  C.startSkill(S, S.player, 'fire-bolt', m.id);
  C.hurt(S, S.player, 1, m);
  assert.ok(S.player.cast);
  run(S, 5);
  assert.ok(m.hp < 5000);
});

test('effects: sleepers wake, ice cracks, the stunned stand still, venom stops at a quarter, bosses shrug', () => {
  const S = world({ lv: 50, stats: { vit: 50 } }), p = S.player, m = spawn(S), boss = spawn(S, 't-boss', 12, 12);
  C.addEffect(S, m, 'sleep', 20, 1, p);
  assert.equal(C.blocked(m), true);
  C.hurt(S, m, 1, p);
  assert.equal(C.blocked(m), false);
  C.addEffect(S, m, 'freeze', 20, 1, p);
  assert.equal(C.derive(S, m).armour.element, 'water');
  C.hurt(S, m, 1, p);
  assert.equal(C.hasEffect(m, 'freeze'), false);
  C.addEffect(S, m, 'stun', 2, 1, p);
  assert.match(C.attack(S, m, p), /move/);
  assert.equal(C.derive(S, m).speed, 0);
  run(S, 2.1);
  assert.equal(C.blocked(m), false);
  C.addEffect(S, p, 'poison', 600, 1, m);
  run(S, 300);
  const share = p.hp / C.derive(S, p).maxHp;
  assert.ok(share > 0.2 && share <= 0.26, `${share}`);
  assert.equal(C.addEffect(S, boss, 'stun', 5, 1, p), false);
  assert.equal(C.addEffect(S, boss, 'poison', 5, 1, p), true);
  const slowed = C.derive(S, p).speed;
  C.addEffect(S, p, 'curse', 5, 1, m);
  assert.ok(C.derive(S, p).speed < slowed && C.derive(S, p).stats.luk === 0);
  C.addEffect(S, p, 'silence', 5, 1, m);
  p.skills['first-aid'] = 1;
  assert.match(C.canUse(S, p, 'first-aid'), /Silenced/);
});

test('hiding, one song at a time, sworn shield, aegis, sentence and the answering blade', () => {
  const S = world({ job: 'thief' }), p = S.player, { ally } = S.people, m = spawn(S);
  p.skills = { conceal: 10 };
  p.sp = 100;
  m.target = 'player';
  C.startSkill(S, p, 'conceal');
  assert.ok(C.unseen(p) && m.target === null && C.derive(S, p).speed === 0);
  assert.match(C.attack(S, m, p), /see/);
  S.clock += 1;
  C.startSkill(S, p, 'conceal');
  assert.equal(p.effects.length, 0);

  C.addEffect(S, p, 'war-drum', 60, 1, p);
  C.addEffect(S, p, 'hearthsong', 60, 1, p);
  assert.deepEqual(p.effects.map(e => e.id), ['hearthsong']);
  p.effects = [];

  C.addEffect(S, ally, 'sworn-shield', 60, 1, p);
  full(S, p); full(S, ally);
  const [mine, hers] = [p.hp, ally.hp];
  C.hurt(S, ally, 30, m);
  assert.deepEqual([p.hp, ally.hp], [mine - 30, hers]);
  ally.effects = [];

  C.addEffect(S, p, 'aegis', 60, 50, p);
  C.hurt(S, p, 30, m);
  assert.equal(p.hp, mine - 30);
  C.hurt(S, p, 30, m);
  assert.equal(p.hp, mine - 40);
  assert.equal(C.hasEffect(p, 'aegis'), false);

  C.addEffect(S, p, 'answering-blade', 5, 5, p);
  const whole = m.hp, now = p.hp;
  C.attack(S, m, p);
  assert.ok(p.hp === now && m.hp < whole && !C.hasEffect(p, 'answering-blade'));
});

test('a monk\'s combo opens step by step', () => {
  const S = world({ job: 'monk', lv: 90, stats: { str: 50, dex: 99 }, weapon: 'knuckle' }), p = S.player, m = spawn(S, 't-boss');
  p.skills = { 'triple-blow': 1, 'chain-blows': 5, 'closing-blow': 5, 'call-spirits': 5 };
  p.sp = 500;
  assert.match(C.canUse(S, p, 'chain-blows', m.id), /moment/);
  for (let i = 0; i < 60 && !C.hasEffect(p, 'combo-1'); i++) C.attack(S, p, m);
  assert.equal(C.startSkill(S, p, 'chain-blows', m.id), null);
  S.clock += 1;
  assert.match(C.canUse(S, p, 'closing-blow', m.id), /lights/);
  C.addEffect(S, p, 'call-spirits', 60, 2, p);
  assert.equal(C.startSkill(S, p, 'closing-blow', m.id), null);
  assert.equal(p.effects.find(e => e.id === 'call-spirits').power, 1);
});

test('traps wait, the falcon follows across maps, and zones end on time', () => {
  const S = world({ job: 'hunter', weapon: 'bow', stats: { dex: 60 } }), p = S.player;
  p.skills = { 'blast-trap': 5, falconry: 1, 'arrow-rain': 10 };
  p.sp = 500;
  assert.equal(C.startSkill(S, p, 'blast-trap', { x: 12, y: 10 }), null);
  run(S, 5);
  assert.equal(S.zones.length, 1);
  const m = spawn(S, 't-boar', 12, 10);
  run(S, 0.1);
  assert.ok(m.hp < 5000 && S.zones.length === 0);
  C.startSkill(S, p, 'falconry');
  run(S, 1);
  S.zones = [];
  p.map = 'elsewhere';
  run(S, 1);
  assert.equal(S.zones[0].map, 'elsewhere');
  C.startSkill(S, p, 'falconry');
  assert.equal(S.zones.length, 0);
  p.map = 'field';
  p.cooldowns = {};
  assert.equal(C.startSkill(S, p, 'arrow-rain', { x: 12, y: 10 }), null);
  S.fx = [];
  run(S, 8);
  assert.equal(S.zones.length, 0);
  assert.equal(S.fx.filter(e => e.t === 'hit' && e.at === m.id).length, 8, 'four seconds, twice a second');
});

/* ---------------------------------------------------------------- Growing, gear, items */

test('classes change at job 10 and job 40', () => {
  const S = world(), p = S.player;
  p.jobLv = 9;
  assert.deepEqual(C.nextClasses(p), []);
  assert.match(C.changeClass(S, p, 'mage'), /job level 10/);
  p.jobLv = 10;
  assert.equal(C.nextClasses(p).length, 6);
  assert.match(C.changeClass(S, p, 'wizard'), /path/);
  assert.equal(C.changeClass(S, p, 'mage'), null);
  assert.deepEqual([p.job, p.jobLv, p.look.outfit], ['mage', 1, 'mage']);
  p.jobLv = 40;
  assert.deepEqual(C.nextClasses(p), ['wizard', 'sage']);
  assert.equal(C.changeClass(S, p, 'sage'), null);
  assert.deepEqual(C.nextClasses(p), []);
  for (const c of Object.values(CLASSES)) assert.ok(c.from === null || CLASSES[c.from].tier === c.tier - 1);
});

test('experience: levels bring points, stop at the top, and keep the promised pace', () => {
  const S = world({ lv: 1 }), p = S.player;
  C.gainExp(S, p, C.expFor(1) + C.expFor(2) + 1, C.jobExpFor(0, 1));
  assert.deepEqual([p.lv, p.exp, p.statPoints, p.jobLv, p.skillPoints], [3, 1, 6, 2, 1]);
  C.gainExp(S, p, 1e12, 1e12);
  assert.deepEqual([p.lv, p.exp, p.jobLv, p.jobExp], [99, 0, 10, 0]);
  assert.equal(p.statPoints, C.statPointsAt(99) - 48);
  for (let lv = 2; lv < 99; lv++) assert.ok(C.expFor(lv) > C.expFor(lv - 1));
  // Fighting time alone, at 3.5 kills a minute as a novice and 5 later. Walking, talking and falls stretch it to about 15 minutes and 4 hours.
  const q = world({ lv: 1 }), a = q.player, worth = lv => C.expFor(lv) / C.killsFor(lv);
  let kills = 0;
  const until = (done, rate) => { const from = kills; while (!done()) { C.gainExp(q, a, worth(a.lv), worth(a.lv) * 0.65); kills++; } return (kills - from) / rate; };
  const first = until(() => a.jobLv >= 10, 3.5);
  C.changeClass(q, a, 'swordsman');
  const second = first + until(() => a.jobLv >= 40, 5);
  assert.ok(first > 9 && first < 17, `first class after ${first} minutes`);
  assert.ok(second > 160 && second < 250, `second class after ${second} minutes`);
});

test('a companion\'s points are spent, following her class', () => {
  for (const job of Object.keys(CLASSES)) {
    const S = world({ job, lv: 60 }), p = S.player;
    Object.assign(p, { statPoints: C.statPointsAt(60), skillPoints: 60 });
    C.autoBuild(S, p);
    assert.ok(p.statPoints < 11, `${job} kept ${p.statPoints} stat points`);
    const max = Object.values(SKILLS).filter(k => C.lineage(job).includes(k.job)).reduce((n, k) => n + k.max, 0);
    assert.equal(Object.values(p.skills).reduce((a, b) => a + b, 0), Math.min(60, max), job);
    for (const id in p.skills) for (const [need, lv] of Object.entries(SKILLS[id].needs)) assert.ok(p.skills[need] >= lv);
    const best = Object.entries(CLASSES[job].plan.stats).sort((a, b) => b[1] - a[1])[0][0];
    assert.equal(Math.max(...Object.values(p.stats)), p.stats[best], job);
  }
});

test('equipment: classes, two hands, two blades, cards and what they add', () => {
  const S = world({ job: 'assassin' }), p = S.player;
  const own = item => { const uid = 'g' + S.nextId++; S.gear[uid] = { item, refine: 0, cards: [] }; return uid; };
  const [a, b, bow, katar, shield, mail] = ['t-dagger', 't-sword', 't-bow', 't-katar', 't-shield', 't-mail'].map(own);
  assert.match(C.equip(S, p, bow), /class/);
  assert.match(C.equip(S, p, mail), /class/);
  assert.equal(C.equip(S, p, a), null);
  assert.equal(C.equip(S, p, shield), null);
  assert.equal(C.derive(S, p).def, 3);
  assert.equal(C.equip(S, p, katar), null);
  assert.deepEqual(p.equip, { weapon: katar });
  assert.equal(C.equip(S, p, a), null);
  p.skills['dual-blades'] = 5;
  assert.equal(C.equip(S, p, b), null);
  assert.deepEqual(p.equip, { weapon: a, shield: b });
  assert.match(C.equip(S, S.people.ally, a), /Someone else|class/);
  S.bag['t-card'] = 3;
  const before = C.derive(S, p).flatAtk;
  assert.equal(C.setCard(S, a, 't-card'), null);
  assert.equal(C.derive(S, p).flatAtk, before + 20);
  assert.equal(C.derive(S, p).bonus.vsRace.beast, 20);
  assert.equal(C.setCard(S, a, 't-card'), null);
  assert.match(C.setCard(S, a, 't-card'), /slot/);
  assert.match(C.setCard(S, shield, 't-card'), /goes into/);
  assert.equal(C.unequip(S, p, 'weapon'), null);
  plain(S);
});

test('refining is safe up to a limit, then breaks as often as it says', () => {
  const S = world({ job: 'swordsman' }), p = S.player;
  Object.assign(S, { coins: 1e9 });
  Object.assign(S.bag, { 'ore-rough': 1e6, 'ore-fine': 1e6 });
  ITEMS['ore-rough'].weight = ITEMS['ore-fine'].weight = 0;
  const uid = hold(S, 'sword');
  for (let i = 0; i < 6; i++) { assert.equal(C.refineChance(S, uid), 100); assert.equal(C.refine(S, uid), 'done'); }
  assert.equal(C.refineChance(S, uid), 60);
  assert.equal(C.derive(S, p).flatAtk, 18); // weapon level 2: +3 each
  let done = 0;
  for (let i = 0; i < 2000; i++) {
    S.gear.x = { item: 't-sword', refine: 6, cards: [] };
    if (C.refine(S, 'x') === 'done') done++; else assert.equal(S.gear.x, undefined);
  }
  near(done / 2000, 0.6, 0.04);
  p.job = 'blacksmith';
  p.skills['master-smith'] = 5;
  assert.equal(C.refineChance(S, uid), 75);
  S.gear[uid].refine = 10;
  assert.match(C.refine(S, uid), /better/);
  S.gear[uid].refine = 9;
  while (S.gear[uid] && C.refine(S, uid) === 'done') S.gear[uid].refine = 9;
  assert.equal(p.equip.weapon, undefined);
  S.bag = {};
  S.gear.y = { item: 't-sword', refine: 0, cards: [] };
  assert.match(C.refine(S, 'y'), /Needs/);
});

test('using items: health with VIT, cures, buffs, needs', () => {
  const S = world({ stats: { vit: 50 } }), p = S.player, fed = [];
  C.hooks.feed = (_, need, n) => fed.push([need, n]);
  assert.match(C.useItem(S, 't-tonic'), /none/);
  S.bag['t-tonic'] = 1;
  p.hp = 100;
  C.addEffect(S, p, 'poison', 50, 1, spawn(S));
  assert.equal(C.useItem(S, 't-tonic'), null);
  assert.equal(p.hp, 200);
  assert.equal(C.hasEffect(p, 'poison'), false);
  assert.equal(C.derive(S, p).bonus.atkPct, 10);
  assert.deepEqual(fed, [['hunger', 5]]);
  assert.equal(S.bag['t-tonic'], undefined);
});

test('the same seed gives the same fight, and it ends', () => {
  const fight = seed => {
    const S = world({ job: 'assassin', weapon: 'dagger', lv: 60, stats: { str: 60, dex: 40, agi: 50, luk: 20 }, seed }), p = S.player, m = spawn(S);
    Object.assign(p.skills, { 'double-attack': 10, envenom: 10, snatch: 5 });
    p.target = m.id;
    for (let i = 0; i < 20 * 300 && alive(m) && alive(p); i++) {
      run(S, DT);
      for (const [a, b] of [[p, m], [m, p]]) if (alive(a) && S.clock >= a.nextHit) { if (a === p && !C.startSkill(S, p, 'envenom', m.id)) continue; a.nextHit = S.clock + C.derive(S, a).delay; C.attack(S, a, b); }
    }
    assert.equal(alive(m) && alive(p), false);
    assert.equal(S.fx.filter(e => e.t === 'die').length, 1);
    plain(S);
    return JSON.stringify(S);
  };
  assert.equal(fight(42), fight(42));
  assert.notEqual(fight(42), fight(43));
});

test('derive is cheap enough to ask for constantly', () => {
  const S = world({ job: 'knight', weapon: 'greatsword' }), m = spawn(S);
  S.player.skillPoints = 99;
  C.autoBuild(S, S.player);
  for (let i = 0; i < 40; i++) S.bag['x' + i] = 1;
  const start = performance.now();
  for (let i = 0; i < 20000; i++) { C.derive(S, S.player); C.derive(S, m); }
  const each = (performance.now() - start) / 40000 * 1000;
  assert.ok(each < 60, `${each.toFixed(1)} microseconds each`);
});

test('with the real content: every item bonus and monster skill is something the rules know', () => {
  const known = new Set('str agi vit int dex luk hp sp hit flee crit aspd atkPct matkPct hpPct spPct speed atk vsRace vsElement vsSize resist effectOnHit dodge def mdef'.split(' '));
  for (const it of Object.values(ITEMS)) {
    for (const key in it.bonus ?? {}) assert.ok(known.has(key), `${it.id}: ${key}`);
    if (it.use?.buff) assert.ok(C.STATUS[it.use.buff.id] || SKILLS[it.use.buff.id], `${it.id}: ${it.use.buff.id}`);
    if (it.weapon) assert.ok(C.SIZE_TABLE[it.weapon], it.id);
  }
  for (const m of Object.values(MONSTERS)) for (const s of m.skills) assert.ok(SKILLS[s.id] && s.lv <= SKILLS[s.id].max, `${m.id}: ${s.id}`);
});

/* ---------------------------------------------------------------- Found by the second check */

test('the class that stands in front has the most health, and the fragile one the least', () => {
  const hp = (job, lv) => { const S = world({ job, lv }); return C.derive(S, S.player).maxHp; };
  for (const lv of [12, 30, 60, 99]) {
    const others = ['archer', 'acolyte', 'thief', 'merchant'].map(job => hp(job, lv));
    assert.ok(hp('swordsman', lv) > Math.max(...others), `swordsman at ${lv}`);
    assert.ok(hp('mage', lv) < Math.min(...others.slice(0, 3)), `mage at ${lv}`);
  }
});

test('a guard ends when the shield comes off', () => {
  const S = world({ job: 'crusader' });
  thing('t-board', 'gear', { slot: 'shield', def: 3, classes: null, lv: 1 });
  S.gear.board = { item: 't-board', refine: 0, cards: [] };
  S.player.equip.shield = 'board';
  S.player.skills = { 'raised-guard': 5, 'swift-step': 1 };
  full(S, S.player);
  assert.equal(C.startSkill(S, S.player, 'raised-guard'), null);
  run(S, 1);
  assert.ok(C.hasEffect(S.player, 'raised-guard'));
  C.unequip(S, S.player, 'shield');
  assert.ok(!C.hasEffect(S.player, 'raised-guard'));
});

test('when the chosen arrows run out he takes others, unless he put them away', () => {
  const S = world({ job: 'archer', weapon: 'bow' });
  Object.assign(S.bag, { 'arrow-iron': 1, arrow: 5 });
  const chosen = 'arrow-iron', other = 'arrow';
  S.flags.ammo = chosen;
  assert.equal(C.derive(S, S.player).ammo, chosen);
  delete S.bag[chosen];
  assert.equal(C.derive(S, S.player).ammo, other);
  S.flags.ammo = null;
  assert.equal(C.derive(S, S.player).ammo, null);
});

test('a shield that breaks at the forge takes its guard with it', () => {
  const S = world({ job: 'crusader' });
  thing('t-frail', 'gear', { slot: 'shield', def: 3, classes: null, lv: 1 });
  S.gear.frail = { item: 't-frail', refine: 9, cards: [] };
  S.player.equip.shield = 'frail';
  C.addEffect(S, S.player, 'raised-guard', 100, 5, S.player);
  Object.assign(S.bag, { 'ore-fine': 99, 'ore-rough': 99 });
  S.coins = 1e6;
  for (let i = 0; i < 80 && S.gear.frail; i++) { S.gear.frail.refine = 9; C.refine(S, 'frail'); }
  assert.ok(!S.gear.frail, 'broken by now');
  assert.ok(!C.hasEffect(S.player, 'raised-guard'));
});

test('a spell whose target is gone costs nothing', () => {
  const S = world({ job: 'mage', stats: { int: 60 } }), m = spawn(S);
  S.player.skills = { 'fire-bolt': 10 };
  full(S, S.player);
  const { sp } = S.player;
  assert.equal(C.startSkill(S, S.player, 'fire-bolt', m.id), null);
  assert.ok(S.player.cast && S.player.sp < sp);
  m.hp = 0;
  run(S, 12);
  assert.equal(S.player.cast, null);
  assert.equal(S.player.sp, sp);
});

test('no change of class makes a man weaker', () => {
  for (const { id, from, tier } of Object.values(CLASSES)) if (tier === 2) for (const lv of [40, 60, 99]) {
    const hp = job => { const S = world({ job, lv }); return C.derive(S, S.player).maxHp; };
    assert.ok(hp(id) >= hp(from), `${from} to ${id} at ${lv}: ${hp(from)} to ${hp(id)}`);
  }
});
