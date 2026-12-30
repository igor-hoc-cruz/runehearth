/** The content holds together: every id leads somewhere, every shape and tile is one we can draw, and every map can be walked. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, ITEM_BUFFS, SHOPS } from '../js/data/items.js';
import { MONSTERS } from '../js/data/monsters.js';
import { MAPS, PLACES, isClear, isOpen, reachable } from '../js/data/maps.js';
import { QUESTS } from '../js/data/quests.js';

const list = text => text.trim().split(/\s+/);
const ELEMENTS = list('neutral water earth fire wind poison holy shadow ghost undead');
const RACES = list('beast insect plant fish demon undead dragon spirit formless human');
const EFFECTS = list('poison burn freeze stun sleep silence blind curse bleed slow provoke');
const SLOTS = list('weapon shield armour cloak shoes head ring charm');
const WEAPONS = list('dagger sword greatsword spear axe mace staff bow knuckle katar instrument book');
const KINDS = list('use food gift loot gear card furniture seed fish material ammo');
const TILES = '.,:#=snimctr~XT^fbo';
const OBJECTS = list(`bed stove table chair bench counter shelf bookcase desk bath toilet mirror wardrobe chest stage instrument easel fireplace fountain
  well lamp sign stall tent hut house tree-big crop fishing-spot anvil cauldron altar pew grave statue dummy board fence barrel crate rug plant brazier hot-spring portal-stone wreck`);
const BODIES = list('blob mushroom rabbit bird bee beetle spider wolf boar cat bear snake frog crab fish bat plant tree skeleton ghost golem elemental dragon scorpion yeti eye armour worm');
const EXTRAS = list(`cat-ears fox-ears wolf-ears rabbit-ears elf-ears horns antlers halo feather-wings bat-wings dragon-wings fox-tail cat-tail wolf-tail fish-tail snake-tail
  dragon-tail leaves flower crown witch-hat glasses scarf hood circlet scales glow`);
const SHAPES = list(`potion herb food bread meat fish fruit root tuber drink sword dagger greatsword spear axe mace staff bow knuckle katar instrument book shield armour robe cloak shoes hat helm
  ring charm card gem ore flower scroll key letter seed feather bone shell cloth wood coin gift bed table chair lamp plant rug stove bath star flame ice bolt leaf skull heart hand
  eye arrow cross sun moon wave wind fist boot wing shieldglow poison music`);
const MOB_SKILLS = list('mob-bite mob-poison mob-stun mob-fire mob-ice mob-bolt mob-quake mob-heal mob-roar mob-curse');
const BONUS = list('str agi vit int dex luk hp sp hit flee crit aspd atkPct matkPct hpPct spPct speed vsRace vsElement vsSize resist effectOnHit');
const NEEDS = list('hunger energy hygiene bladder social fun');
const MAP_IDS = list('hollowmere home tavern chapel guildhall smithy store library bathhouse meadow mine woods shore desert crypt marsh snowfield ruins keep');
const OUTSIDE = list('meadow woods shore desert marsh snowfield ruins');
const PLACE_IDS = list(`square-fountain square-bench1 square-bench2 square-bench3 square-bench4 market-stall1 market-stall2 market-stall3 park-bench1 park-bench2
  pond farm graveyard training-yard town-gate home-guest1 home-guest2 home-bed tavern-bar tavern-kitchen tavern-table1 tavern-table2 tavern-table3 tavern-table4
  tavern-stage chapel-altar chapel-pew1 chapel-pew2 chapel-infirmary guild-desk guild-board guild-yard smithy-forge smithy-counter
  store-counter library-desk library-table1 library-table2 bath-pool1 bath-pool2 bath-desk glade-tree glade-hut1 glade-hut2
  glade-fire cove-rocks cove-pool oasis-tent1 oasis-tent2 oasis-pool oasis-stall lodge-hearth lodge-room1 lodge-room2
  lodge-spring marsh-hut marsh-hut-in`).concat(Array.from({ length: 10 }, (_, i) => `house${i + 1}`));
const HIDDEN = list('glade-hut2 oasis-tent2 lodge-room2 marsh-hut-in').concat(PLACE_IDS.filter(id => id.startsWith('house')));
const PEOPLE = list(`mira elsbeth tamsin odette rowan juniper sabine wren isolde coralie sylvaine kitsa faye nerissa zahra amrita yukina freydis morwen lilith
  aldous garrick bram corvin tobias hal osric pell`);

const items = Object.values(ITEMS), monsters = Object.values(MONSTERS), maps = Object.values(MAPS), quests = Object.values(QUESTS);
const hex = /^#[0-9a-f]{6}$/;
const isIn = (set, value, where) => assert.ok(set.includes(value), `${where}: ${value}`);

function checkBonus(bonus, where) {
  for (const [key, value] of Object.entries(bonus)) {
    isIn(BONUS, key, where);
    if (key === 'vsRace') Object.keys(value).forEach(race => isIn(RACES, race, where));
    if (key === 'vsElement' || key === 'resist') Object.keys(value).forEach(el => isIn(ELEMENTS, el, where));
    if (key === 'vsSize') Object.keys(value).forEach(size => isIn(['small', 'medium', 'large'], size, where));
    if (key === 'effectOnHit') isIn(EFFECTS, value.id, where);
  }
}

test('items follow the contract', () => {
  assert.ok(items.length >= 200);
  for (const it of items) {
    const at = it.id;
    assert.equal(ITEMS[it.id], it);
    isIn(KINDS, it.kind, at); isIn(SHAPES, it.look.shape, at);
    assert.match(it.look.colour, hex, at); assert.match(it.look.colour2, hex, at);
    assert.ok(it.name && it.text && it.price > 0 && it.weight >= 0, at);
    if (it.bonus) checkBonus(it.bonus, at);
    if (it.use) {
      (it.use.cure ?? []).forEach(effect => isIn(EFFECTS, effect, at));
      Object.keys(it.use.need ?? {}).forEach(need => isIn(NEEDS, need, at));
      if (it.use.buff) assert.ok(ITEM_BUFFS[it.use.buff.id], at);
    }
    if (it.kind === 'gear') {
      isIn(SLOTS, it.slot, at);
      assert.ok(it.lv >= 1 && it.lv <= 90 && it.slots >= 0 && it.slots <= 4, at);
      if (it.slot === 'weapon') { isIn(WEAPONS, it.weapon, at); isIn(ELEMENTS, it.element, at); assert.ok(it.atk > 0 && it.range > 0 && it.weaponLv >= 1 && it.weaponLv <= 4, at); }
    }
    if (it.kind === 'card') isIn(SLOTS, it.fits, at);
    if (it.kind === 'furniture') { isIn(OBJECTS, it.object, at); assert.ok(it.w > 0 && it.h > 0, at); }
    if (it.kind === 'gift') assert.ok(it.tags.length, at);
    if (it.kind === 'ammo') { isIn(ELEMENTS, it.element, at); assert.ok(it.atk > 0, at); }
    if (it.kind === 'seed') assert.ok(ITEMS[it.grows] && it.hours > 0, at);
    if (it.kind === 'fish') it.where.forEach(map => { assert.ok(MAPS[map]?.objects.some(o => o.type === 'fishing-spot'), `${at}: nowhere to fish in ${map}`); });
    for (const part of Object.keys(it.recipe ?? {})) assert.ok(ITEMS[part], `${at} needs ${part}`);
  }
  for (const id of ['ore-rough', 'ore-fine', 'warp-feather', 'promise-ring']) assert.ok(ITEMS[id], id);
  for (const kind of WEAPONS) {
    const levels = items.filter(it => it.weapon === kind).map(it => it.lv);
    assert.ok(levels.length >= 5 && Math.min(...levels) <= 5 && Math.max(...levels) >= 77, kind);
  }
  for (const slot of SLOTS) assert.ok(items.some(it => it.slot === slot), slot);
  assert.ok(items.filter(it => it.kind === 'fish').length >= 10 && items.filter(it => it.kind === 'furniture').length >= 25);
});

test('everything can be found, bought, made, caught or earned', () => {
  const found = new Set([...Object.values(SHOPS).flatMap(shop => shop.sells), ...monsters.flatMap(m => [m.card, ...m.drops.map(d => d.item)]),
    ...quests.flatMap(q => Object.keys(q.reward.items)), ...items.filter(it => it.kind === 'fish').map(it => it.id), ...items.filter(it => it.recipe).map(it => it.id), ...items.map(it => it.grows)]);
  assert.deepEqual(items.filter(it => !found.has(it.id)).map(it => it.id), []);
});

test('cooking and brewing pay a little for skill, never a fortune', () => {
  const sold = new Set(Object.values(SHOPS).flatMap(shop => shop.sells));
  for (const it of items.filter(i => i.recipe && Object.keys(i.recipe).every(part => sold.has(part)))) {
    const cost = Object.entries(it.recipe).reduce((sum, [part, n]) => sum + ITEMS[part].price * n, 0);
    assert.ok(it.price * 0.5 <= cost * (it.skill < 3 ? 1 : 1.5), `${it.id}: sells for ${it.price * 0.5}, costs ${cost}`);
  }
});

test('shops', () => {
  for (const [id, shop] of Object.entries(SHOPS)) {
    assert.equal(shop.id, id); isIn(PEOPLE, shop.keeper, id);
    shop.sells.forEach(item => assert.ok(ITEMS[item], `${id} sells ${item}`));
    assert.equal(new Set(shop.sells).size, shop.sells.length, `${id} lists something twice`);
  }
});

test('monsters follow the contract', () => {
  assert.ok(monsters.length >= 45);
  const cards = new Set();
  for (const m of monsters) {
    const at = m.id;
    isIn(['feral', 'calm'], m.mood, at); isIn(ELEMENTS, m.element, at); isIn(RACES, m.race, at); isIn(['small', 'medium', 'large'], m.size, at);
    isIn(BODIES, m.look.body, at); m.look.extras.forEach(extra => isIn(EXTRAS, extra, at));
    assert.notEqual(m.race, 'human', `${at}: people are never monsters`);
    assert.match(m.look.colour, hex); assert.match(m.look.colour2, hex);
    assert.ok(m.elementLv >= 1 && m.elementLv <= 4 && m.lv >= 1 && m.lv <= 99 && m.atk[0] <= m.atk[1] && m.text, at);
    for (const key of ['hp', 'matk', 'def', 'mdef', 'range', 'speed', 'attackDelay', 'exp', 'jobExp', 'sight']) assert.ok(Number.isFinite(m[key]) && m[key] >= 0, `${at}.${key}`);
    m.skills.forEach(s => { isIn(MOB_SKILLS, s.id, at); assert.ok(s.lv >= 1 && s.lv <= 10 && s.percent > 0); });
    m.drops.forEach(d => { assert.ok(ITEMS[d.item], `${at} drops ${d.item}`); assert.ok(d.percent > 0 && d.percent <= 100); assert.notEqual(ITEMS[d.item].kind, 'card'); });
    assert.equal(ITEMS[m.card]?.kind, 'card', at);
    assert.ok(!cards.has(m.card)); cards.add(m.card);
    assert.ok(maps.some(map => map.spawns.some(s => s.monster === m.id)), `${at} lives nowhere`);
  }
  assert.equal(cards.size, items.filter(it => it.kind === 'card').length, 'one card per monster');
  for (let lv = 1; lv < 95; lv += 5) assert.ok(monsters.some(m => m.lv >= lv && m.lv < lv + 6), `nobody around level ${lv}`);
  const calm = monsters.filter(m => m.mood === 'calm').length / monsters.length;
  assert.ok(calm > 0.35 && calm < 0.65, `${calm} calm`);
});

test('maps follow the contract', () => {
  assert.deepEqual(Object.keys(MAPS).sort(), [...MAP_IDS].sort());
  for (const map of maps) {
    assert.equal(map.ground.length, map.h, map.id);
    for (const row of map.ground) { assert.equal(row.length, map.w, map.id); for (const tile of row) assert.ok(TILES.includes(tile), `${map.id}: ${tile}`); }
    const ids = map.objects.filter(o => o.id).map(o => o.id);
    assert.equal(new Set(ids).size, ids.length, `${map.id} has two objects with one id`);
    for (const o of map.objects) {
      isIn(OBJECTS, o.type, map.id);
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= map.w && o.y + o.h <= map.h, `${map.id}: ${o.type} hangs over the edge`);
    }
    const solid = new Map();
    for (const o of map.objects.filter(o => !['rug', 'crop'].includes(o.type) && o.solid !== false)) {
      for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
        assert.ok(!solid.has(`${x},${y}`), `${map.id}: ${o.type} and ${solid.get(`${x},${y}`)} share ${x},${y}`);
        solid.set(`${x},${y}`, o.type);
      }
    }
    for (const s of map.spawns) {
      assert.ok(MONSTERS[s.monster], `${map.id}: ${s.monster}`);
      assert.ok(MONSTERS[s.monster].lv >= map.lv[0] && MONSTERS[s.monster].lv <= map.lv[1], `${s.monster} in ${map.id}`);
      if (MONSTERS[s.monster].boss) assert.ok(isOpen(map, s.x, s.y), `${s.monster} has no lair`);
    }
  }
  for (const id of OUTSIDE) for (const mood of ['calm', 'feral']) assert.ok(MAPS[id].spawns.some(s => MONSTERS[s.monster].mood === mood), `${id} has nothing ${mood}`);
  for (const id of OUTSIDE) assert.ok(MAPS[id].w >= 70 && MAPS[id].w <= 90 && MAPS[id].h >= 70 && MAPS[id].h <= 90, id);
  for (const id of ['mine', 'crypt', 'keep']) assert.equal(MAPS[id].spawns.filter(s => MONSTERS[s.monster].boss).length, 1, id);
  assert.equal(OUTSIDE.flatMap(id => MAPS[id].spawns).filter(s => MONSTERS[s.monster].boss).length, 2, 'two field bosses');
  assert.equal(MAPS.home.home, true);
});

test('every open cell, place and useful object can be reached from every portal', () => {
  for (const map of maps) {
    const seen = reachable(map, map.portals[0].x, map.portals[0].y);
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (isOpen(map, x, y)) assert.ok(seen[y * map.w + x], `${map.id} ${x},${y} is cut off`);
    for (const p of map.portals) for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) assert.ok(isOpen(map, x, y), `${map.id}: blocked portal ${x},${y}`);
    for (const o of map.objects) {
      let near = false;
      for (let y = o.y - 1; y <= o.y + o.h; y++) for (let x = o.x - 1; x <= o.x + o.w; x++) near ||= isOpen(map, x, y);
      assert.ok(near, `${map.id}: nobody can get to the ${o.type} at ${o.x},${o.y}`);
    }
  }
});

test('portals lead to open ground beside a way back', () => {
  for (const map of maps) for (const { to } of map.portals) {
    const there = MAPS[to.map], where = `${map.id} to ${to.map} ${to.x},${to.y}`;
    assert.ok(there && isOpen(there, to.x, to.y), where);
    assert.ok(!there.portals.some(p => to.x >= p.x && to.x < p.x + p.w && to.y >= p.y && to.y < p.y + p.h), `${where} lands on a portal`);
    assert.ok(there.portals.some(p => p.to.map === map.id && Math.hypot(p.x - to.x, p.y - to.y) < 6), `${where} has no way back`);
  }
});

test('places', () => {
  for (const id of PLACE_IDS) assert.ok(PLACES[id], `missing ${id}`);
  for (const [id, p] of Object.entries(PLACES)) {
    assert.ok(MAPS[p.map] && isOpen(p.map, p.x, p.y), `${id} is blocked`);
    assert.ok(!MAPS[p.map].portals.some(g => p.x >= g.x && p.x < g.x + g.w && p.y >= g.y && p.y < g.y + g.h), `${id} is on a portal`);
    assert.equal(p.hidden, HIDDEN.includes(id), id);
    assert.ok(p.name && p.act && p.dir >= 0 && p.dir <= 3, id);
  }
  const houses = MAPS.hollowmere.objects.filter(o => o.type === 'house');
  assert.equal(houses.filter(o => /^house\d+$/.test(o.id)).length, 10);
  for (const o of houses) {
    assert.ok(o.id && o.name && o.style >= 0 && o.style <= 9);
    assert.ok(isOpen('hollowmere', o.door.x, o.door.y), o.id);
    assert.ok(MAPS.hollowmere.portals.some(p => p.x === o.door.x && p.y === o.door.y) || PLACES[o.id], `${o.id} has a painted door`);
  }
});

test('water stops feet, not arrows; walls stop both', () => {
  const find = tile => { for (const [y, row] of MAPS.meadow.ground.entries()) { const x = row.indexOf(tile); if (x >= 0 && !MAPS.meadow.objects.some(o => o.x === x && o.y === y)) return [x, y]; } };
  assert.equal(isOpen('meadow', ...find('~')), false); assert.equal(isClear('meadow', ...find('~')), true);
  assert.equal(isOpen('meadow', ...find('X')), false); assert.equal(isClear('meadow', ...find('X')), false);
  assert.equal(isOpen('meadow', -1, 5), false); assert.equal(isClear('meadow', 5, 999), false);
  const { x, y } = PLACES['square-fountain'];
  assert.equal(isOpen('hollowmere', x + 0.9, y + 0.9), true);
});

test('quests', () => {
  assert.ok(quests.length >= 30);
  for (const q of quests) {
    const [kind] = Object.keys(q.goal).filter(key => key !== 'n'), id = q.goal[kind];
    isIn(PEOPLE, q.giver, q.id);
    assert.ok({ kill: MONSTERS[id], bring: ITEMS[id], befriend: PEOPLE.includes(id), reach: MAPS[id] }[kind], `${q.id}: ${kind} ${id}`);
    assert.ok(q.goal.n >= 1 && q.name && q.text && q.done, q.id);
    if (kind === 'befriend') assert.ok(q.goal.n <= 100);
    if (kind === 'kill') assert.ok(MONSTERS[id].lv - q.lv <= 9, `${q.id} asks too much of level ${q.lv}`);
    Object.keys(q.reward.items).forEach(item => assert.ok(ITEMS[item], `${q.id} gives ${item}`));
    q.needs.forEach(need => assert.ok(QUESTS[need], `${q.id} needs ${need}`));
  }
  const main = quests.filter(q => q.main);
  assert.ok(main.length >= 10 && main.at(-1).goal.kill === 'vhorrak');
  main.forEach((q, i) => assert.ok(i === 0 || q.lv >= main[i - 1].lv, `${q.id} comes too early`));
  const board = quests.filter(q => q.repeat);
  assert.ok(board.length >= 5 && board.every(q => q.giver === 'rowan'));
});

test('no long dashes in anything a player reads', () => {
  for (const [name, data] of Object.entries({ ITEMS, SHOPS, MONSTERS, MAPS, PLACES, QUESTS })) assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(data)), name);
});

test('no file uses a name of another file without importing it', () => {
  const read = dir => readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? read(`${dir}/${f.name}`) : [[`${dir}/${f.name}`, readFileSync(`${dir}/${f.name}`, 'utf8')]]));
  const files = read(fileURLToPath(new URL('../js', import.meta.url))), shared = new Set(files.flatMap(([, text]) => [...text.matchAll(/^export (?:const|function|let) ([A-Z_][A-Z_]+)\b/gm)].map(m => m[1])));
  assert.ok(shared.size > 20);
  for (const [file, text] of files) for (const name of shared) {
    const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
    if (!new RegExp(`(?<![.\\w$])${name}(?![\\w$:])`).test(code)) continue;
    assert.ok(new RegExp(`import \\{[^}]*\\b${name}\\b|\\b(const|let|function) ${name}\\b|, ${name} = `).test(code), `${file} uses ${name}`);
  }
});
