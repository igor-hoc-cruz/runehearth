/**
 * The player's daily life: needs, moods, traits, wishes, life skills, careers and everything he can do with things,
 * plus where the townspeople are at each hour. social.js handles what happens between people.
 *
 * S.life = { at, lv, needs: { [need]: 0-100 }, traits: [id], moodlets: [{ id, name, value, until, text }],
 *   skills: { [lifeSkill]: { lv, xp } }, career: null | { id, rank, perf, last, missed, since },
 *   act: null | { id, name, object: { type, x, y, map }, start, until, pose }, garden: { 'map:x:y': { seed, grown, wet, ripe } },
 *   wishes: [{ id, count, promised, until }], lifetime: { id, done }, searched: { 'map:x:y': day } }
 */
import { DAY, alive, between, chance, clamp, day, emit, hour, minutes, note, pick, rand } from '../state.js';
import { ITEMS } from '../data/items.js';
import { MAPS, PLACES } from '../data/maps.js';
import { PEOPLE, TRAITS } from '../data/people.js';
import { CLASSES } from '../data/classes.js';
import { autoBuild, derive, expFor, gainExp, jobExpFor, restore } from './combat.js';
import { give, moveTo, take } from '../world.js';
import { crowd, heard, isMarried, socialPlace } from './social.js';

/* ---------------------------------------------------------------- Needs */

/** `drop` is what a need loses in a world minute; each step of `feels` is [below or above, name, value, why]. */
export const NEEDS = {
  hunger: { name: 'Hunger', drop: 0.08, high: [85, 'Well fed', 8, 'A full stomach'], low: [[35, 'Hungry', -8, 'It has been a while since he ate'], [12, 'Starving', -25, 'He has not eaten for far too long']] },
  energy: { name: 'Energy', drop: 0.082, high: [90, 'Wide awake', 6, 'Plenty of rest'], low: [[25, 'Tired', -10, 'It has been a long day'], [10, 'Worn out', -25, 'He can hardly stand']] },
  hygiene: { name: 'Hygiene', drop: 0.055, high: [90, 'Squeaky clean', 6, 'Fresh from the water'], low: [[30, 'Grubby', -8, 'He could do with a bath'], [10, 'Reeking', -18, 'People are standing upwind']] },
  bladder: { name: 'Bladder', drop: 0.13, high: null, low: [[25, 'Needs to go', -6, 'He should find a toilet'], [10, 'Really needs to go', -18, 'It will not wait much longer']] },
  social: { name: 'Company', drop: 0.05, high: [85, 'In good company', 6, 'He has had some good talks'], low: [[25, 'Lonely', -10, 'He has hardly spoken to anyone'], [8, 'Desperately lonely', -18, 'He would talk to a turnip']] },
  fun: { name: 'Fun', drop: 0.06, high: [85, 'Having fun', 8, 'Life is good today'], low: [[25, 'Bored', -8, 'All work and no play'], [8, 'Bored stiff', -16, 'Nothing has been fun for days']] },
};
const ASLEEP = 0.4; // needs run slower while he sleeps

const traitsOf = S => (S.life.traits ?? []).map(id => TRAITS[id]);
/** Everything his traits do to one number, multiplied together. */
const byTraits = (S, read) => traitsOf(S).reduce((v, t) => v * (read(t) ?? 1), 1);

export function feed(S, need, n) {
  const { needs } = S.life;
  if (!needs || !(need in needs)) return;
  const more = need === 'hunger' && skillLevel(S, 'cooking') >= 10 ? 1.25 : 1;
  needs[need] = clamp(needs[need] + n * more, 0, 100);
  if (need === 'hunger' && n >= 20) {
    addMoodlet(S, 'meal', 'Good meal', Math.round((4 + n / 12) * byTraits(S, t => t.meal)), 240, 'Something warm and properly cooked');
    happen(S, 'eat', {});
  }
}

/* ---------------------------------------------------------------- Mood */

export function addMoodlet(S, id, name, value, minutesLeft, text) {
  if (!value || !S.life.moodlets) return;
  S.life.moodlets = S.life.moodlets.filter(m => m.id !== id);
  S.life.moodlets.push({ id, name, value, until: S.clock + minutesLeft, text });
}

const MOODS = [[60, 'Elated'], [35, 'Happy'], [12, 'Content'], [-12, 'Fine'], [-35, 'Low'], [-60, 'Unhappy'], [-101, 'Miserable']];

/** The mood is the sum of its moodlets. Those with `until: null` last for as long as their cause does. */
export function mood(S) {
  const L = S.life, list = [];
  if (!L.needs) return { value: 0, name: 'Fine', moodlets: list };
  const lasting = (id, name, value, text) => { if (value) list.push({ id, name, value: Math.round(value), until: null, text }); };
  for (const [id, need] of Object.entries(NEEDS)) {
    const v = L.needs[id], minds = id === 'hygiene' ? byTraits(S, t => t.dirt) : 1;
    const low = need.low.findLast(step => v < step[0]);
    if (low) lasting(id, low[1], low[2] * minds, low[3]);
    else if (need.high && v > need.high[0]) lasting(id, need.high[1], need.high[2], need.high[3]);
  }
  const now = hour(S), indoors = MAPS[S.player.map]?.indoor;
  for (const t of traitsOf(S)) {
    if (t.cheer) lasting(t.id, t.name, t.cheer, t.text);
    if (t.hours && (t.hours.from < t.hours.to ? now >= t.hours.from && now < t.hours.to : now >= t.hours.from || now < t.hours.to)) lasting(t.id, t.name, t.hours.value, 'This is his time of day');
    const place = indoors ? t.indoors : t.outside;
    if (place) lasting(t.id, t.name, place, indoors ? 'A roof over his head' : 'The open sky');
  }
  if (L.lifetime.done) lasting('fulfilled', 'Fulfilled', 10, `${LIFETIME[L.lifetime.id].name}: he did it`);
  if (S.player.map === 'home') lasting('home', 'Home comforts', Math.min(12, comfort(S)), 'A cottage with his own things in it');
  list.push(...L.moodlets.filter(m => m.until > S.clock));
  const value = clamp(list.reduce((sum, m) => sum + m.value, 0), -100, 100);
  return { value, name: MOODS.find(([from]) => value >= from)[1], moodlets: list };
}
const comfort = S => S.home.furniture.reduce((sum, f) => sum + (ITEMS[f.item].quality ?? 1), 0) + (skillLevel(S, 'handiness') >= 10 ? 6 : 0);

/** What the mood and the traits do in a fight. The mood alone gives at most 8 percent, up or down. */
export function moodBonus(S) {
  if (!S.life?.needs) return {};
  const v = mood(S).value / 100;
  const bonus = { atkPct: Math.round(8 * v), matkPct: Math.round(8 * v), hit: Math.round(5 * v), flee: Math.round(5 * v) };
  const extras = traitsOf(S).map(t => t.bonus);
  if (S.life.lifetime.done) extras.push(LIFETIME_BONUS);
  for (const extra of extras) for (const [key, n] of Object.entries(extra ?? {})) {
    if (typeof n === 'object') { bonus[key] ??= {}; for (const k in n) bonus[key][k] = (bonus[key][k] ?? 0) + n[k]; } else bonus[key] = (bonus[key] ?? 0) + n;
  }
  return bonus;
}

/* ---------------------------------------------------------------- Life skills */

export const LIFE_SKILLS = {
  cooking: { name: 'Cooking', text: 'Better recipes, better evenings.', unlocks: { 3: 'Cooks in three quarters of the time', 5: 'One dish in four comes out double', 10: 'Every meal fills him a quarter more' } },
  fishing: { name: 'Fishing', text: 'Rarer fish bite for patient hands.', unlocks: { 3: 'Fish bite much more often', 5: 'One catch in four is two fish', 10: 'Never comes away with an empty line' } },
  gardening: { name: 'Gardening', text: 'Things grow where he has been.', unlocks: { 3: 'One more from every plant', 5: 'Plants grow a quarter faster', 7: 'One watering lasts two days', 10: 'Two more from every plant' } },
  charisma: { name: 'Charisma', text: 'People say yes a little more often with every level.', unlocks: { 3: 'New people like him from the start', 5: 'Learns two things at once about people', 7: 'His stories go stale more slowly', 10: 'An honest apology is always heard' } },
  music: { name: 'Music', text: 'From a hum to a full house.', unlocks: { 2: 'Can perform on a stage', 3: 'Can serenade', 5: 'Half as much again in the hat', 8: 'Everyone who hears him play likes him better', 10: 'Twice as much in the hat' } },
  smithing: { name: 'Smithing', text: 'Iron, fire and stubbornness.', unlocks: { 3: 'Forges in three quarters of the time', 5: 'Pieces of level 24 and up', 8: 'Pieces of level 36 and up' } },
  alchemy: { name: 'Alchemy', text: 'Knowing which leaf, and when to stop stirring.', unlocks: { 3: 'Brews in three quarters of the time', 5: 'One brew in four fills two bottles', 10: 'One brew in two fills two bottles' } },
  handiness: { name: 'Handiness', text: 'Chairs that do not wobble.', unlocks: { 3: 'Mended trinkets pay double', 5: 'His own bed rests him a sixth better', 8: 'Bathing takes half the time', 10: 'His home is a comfort to come back to' } },
};
export const skillXp = lv => Math.round(90 * lv ** 1.3); // about two hours of play from 1 to 10
export const skillLevel = (S, id) => S.life.skills?.[id]?.lv ?? 1;

export function gainLife(S, id, xp) {
  const s = S.life.skills?.[id];
  if (!s || s.lv >= 10) return;
  const m = mood(S).value;
  s.xp += xp * byTraits(S, t => t.learn?.[id]) * (m > 35 ? 1.15 : m < -35 ? 0.8 : 1);
  while (s.lv < 10 && s.xp >= skillXp(s.lv)) {
    s.xp -= skillXp(s.lv);
    s.lv++;
    const { name, unlocks } = LIFE_SKILLS[id];
    note(S, `${name} is now level ${s.lv}.${unlocks[s.lv] ? ` ${unlocks[s.lv]}.` : ''}`, 'good');
    happen(S, 'lifeskill', { skill: id, lv: s.lv });
  }
  if (s.lv >= 10) s.xp = 0;
}

/* ---------------------------------------------------------------- Careers */

const PAY = [90, 130, 190, 270, 380, 520, 720, 1000], SKILL_FOR = [1, 2, 3, 4, 5, 6, 8, 9], LEVEL_FOR = [1, 5, 12, 20, 30, 42, 55, 68];
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekday = S => (day(S) - 1) % 7;            // 0 is Monday, the day he arrives
export const weekdayName = S => WEEK[weekday(S)];

/** A shift starts when he goes to work at one of `at` on the right map, between `from` and an hour before the end. */
export const CAREERS = {
  guard: { name: 'Town guard', text: 'Watch the gate, mind the geese.', skills: [], maps: ['guildhall', 'hollowmere'], at: ['dummy'], where: 'a training dummy', from: 7, hours: 6, off: [5, 6], pose: 'guard', factor: 1.15,
    ranks: ['Gate hand', 'Watchman', 'Lamp patrol', 'Corporal', 'Sergeant', 'Road warden', 'Lieutenant', 'Shield of Hollowmere'] },
  scholar: { name: 'Scholar', text: 'Copy, sort, and one day be quoted.', skills: ['alchemy'], maps: ['library'], at: ['desk', 'bookcase'], where: 'the library', from: 9, hours: 6, off: [5, 6], pose: 'read', factor: 1.1,
    ranks: ['Page turner', 'Copyist', 'Junior archivist', 'Herbal scholar', 'Reader in elixirs', 'Archivist', 'Doctor of remedies', 'Luminary'] },
  cook: { name: 'Cook', text: 'Osric\'s kitchen, Osric\'s rules.', skills: ['cooking'], maps: ['tavern'], at: ['stove', 'counter'], where: 'the tavern kitchen', from: 10, hours: 6, off: [0, 1], pose: 'cook', factor: 1,
    ranks: ['Potato peeler', 'Pot stirrer', 'Second pair of hands', 'Line cook', 'Sauce hand', 'Under chef', 'Head cook', 'Master of the hearth'] },
  grower: { name: 'Fisher and farmer', text: 'Up with the birds, home with the mud.', skills: ['gardening', 'fishing'], maps: ['hollowmere'], at: ['crop', 'fishing-spot', 'stall'], where: 'the fields, the pond or a market stall', from: 5, hours: 6, off: [2, 6], pose: 'farm', factor: 1,
    ranks: ['Weed puller', 'Net mender', 'Field hand', 'Boat hand', 'Orchard keeper', 'Harvest lead', 'Provider', 'Heart of the valley'] },
  musician: { name: 'Musician', text: 'Late nights and a hat full of coins.', skills: ['music'], maps: ['tavern'], at: ['stage', 'instrument'], where: 'the tavern stage', from: 18, hours: 5, off: [0, 2], pose: 'play', factor: 1.05,
    ranks: ['Tambourine shaker', 'Chorus voice', 'Ballad singer', 'Fiddler', 'Name on the poster', 'Band leader', 'Headliner', 'Legend of the Kettle'] },
};
const bestOf = (S, list) => Math.max(0, ...list.map(id => skillLevel(S, id)));

/** His job as the page may want to show it, or null. */
export function careerInfo(S) {
  const mine = S.life.career;
  if (!mine) return null;
  const c = CAREERS[mine.id], next = mine.rank + 1;
  return {
    ...mine, name: c.name, title: c.ranks[mine.rank], pay: pay(S, c, mine.rank), from: c.from, to: c.from + c.hours, where: c.where, days: WEEK.filter((_, i) => !c.off.includes(i)),
    next: c.ranks[next] ?? null, needs: next > 7 ? null : c.skills.length ? { skills: c.skills, level: SKILL_FOR[next] } : { playerLevel: LEVEL_FOR[next] },
  };
}
const pay = (S, c, rank) => Math.round(PAY[rank] * c.factor * byTraits(S, t => t.pay));
const readyFor = (S, c, rank) => (c.skills.length ? bestOf(S, c.skills) >= SKILL_FOR[rank] : S.player.lv >= LEVEL_FOR[rank]);

function whyNoShift(S, c) {
  const mine = S.life.career, now = hour(S);
  if (c.off.includes(weekday(S))) return 'It is his day off';
  if (mine.last === day(S)) return 'He has done his shift today';
  if (now < c.from) return `Work starts at ${c.from}:00`;
  if (now >= c.from + c.hours - 1) return 'Too late for today\'s shift';
  return null;
}

/** Pays for the hours he was there, and moves him up when he has earned it. */
function endShift(S, act) {
  const mine = S.life.career, c = CAREERS[mine.id], share = clamp((S.clock - act.start) / (c.hours * 60), 0, 1), earned = Math.round(pay(S, c, mine.rank) * share);
  mine.last = day(S);
  mine.missed = 0;
  S.coins += earned;
  const spare = c.skills.length ? bestOf(S, c.skills) - SKILL_FOR[mine.rank] : (S.player.lv - LEVEL_FOR[mine.rank]) / 5;
  mine.perf = clamp(mine.perf + (24 + mood(S).value * 0.2 + 4 * clamp(spare, 0, 3)) * share * byTraits(S, t => t.work), 0, 100);
  note(S, `${c.ranks[mine.rank]}: ${earned} coins for the shift.`, 'good');
  happen(S, 'work', {});
  if (mine.perf < 100 || mine.rank >= 7) return;
  if (!readyFor(S, c, mine.rank + 1)) return note(S, c.skills.length ? `The next step needs ${c.skills.map(id => LIFE_SKILLS[id].name).join(' or ')} level ${SKILL_FOR[mine.rank + 1]}.` : `The next step needs level ${LEVEL_FOR[mine.rank + 1]}.`);
  mine.rank++;
  mine.perf = 0;
  S.coins += earned;
  note(S, `Promoted! You are now ${c.ranks[mine.rank]}, with a bonus of ${earned} coins.`, 'good');
  addMoodlet(S, 'promoted', 'Promoted', 25, DAY, `${c.ranks[mine.rank]} has a good sound to it`);
  happen(S, 'promote', { rank: mine.rank });
}

/** Once a day: whoever stays away from work hears about it. */
function checkWork(S) {
  const mine = S.life.career, yesterday = day(S) - 1;
  if (!mine || mine.since > yesterday || mine.last === yesterday || CAREERS[mine.id].off.includes((yesterday - 1) % 7)) return;
  mine.missed++;
  mine.perf = Math.max(0, mine.perf - 15);
  if (mine.missed < 4) return note(S, 'You missed work yesterday.', 'bad');
  S.life.career = null;
  note(S, 'After four missed shifts, they have found somebody else for the job.', 'bad');
  addMoodlet(S, 'fired', 'Let go', -15, DAY, 'He lost his job');
}

/* ---------------------------------------------------------------- Recipes */

/** Cooking and brewing come with the items; the forge and the workbench are ours. */
const made = (skill, rows) => rows.map(([item, level, needs, n = 1]) => ({ item, skill, level, needs, n }));
export const RECIPES = [
  ...Object.values(ITEMS).filter(i => i.recipe && i.craft).map(i => ({ item: i.id, skill: i.craft, level: i.skill, needs: i.recipe, n: 1 })),
  ...made('smithing', [
    ['arrow-iron', 1, { 'iron-lump': 1, 'bark-chip': 1 }, 30], ['barrel-lid', 1, { 'bark-chip': 2, 'iron-lump': 1 }], ['copper-ring', 1, { 'iron-lump': 1, coal: 1 }], ['fine-whetstone', 2, { 'pebble-heart': 1, 'stone-shard': 1 }],
    ['militia-sword', 3, { 'iron-lump': 6, coal: 4, 'wolf-fang': 2 }], ['round-shield', 3, { 'iron-lump': 4, bristle: 2, coal: 1 }], ['guard-spear', 4, { 'iron-lump': 6, coal: 3, 'wolf-fang': 2 }], ['river-blade', 5, { 'iron-lump': 8, coal: 4, 'sea-scale': 3 }],
    ['chainmail', 6, { 'iron-lump': 10, coal: 5, 'plate-scrap': 2 }], ['arrow-silver', 6, { 'moon-silver': 1, 'bark-chip': 2 }, 60], ['steel-longblade', 8, { 'iron-lump': 14, coal: 8, 'plate-scrap': 4 }], ['ring-of-might', 9, { 'moon-silver': 3, 'ember-shard': 2, 'star-dust': 2 }],
  ]),
  ...made('handiness', [
    ['chair-pine', 1, { 'bark-chip': 2 }], ['arrow', 1, { 'bark-chip': 1, 'leaf-scrap': 1 }, 40], ['carved-wolf', 2, { 'bark-chip': 2, 'wolf-fang': 1 }], ['table-pine', 2, { 'bark-chip': 4 }], ['shelf-wall', 3, { 'bark-chip': 3, 'iron-lump': 1 }], ['lamp-paper', 4, { 'wisp-wax': 1, 'bark-chip': 1 }],
    ['wool-scarf', 4, { 'soft-fur': 5, 'spider-silk': 1 }], ['dummy-straw', 5, { 'bark-chip': 5, 'soft-fur': 4 }], ['music-box', 6, { 'bark-chip': 2, 'iron-lump': 2, 'shiny-shell': 2 }], ['bookcase-oak', 7, { 'bark-chip': 10, 'iron-lump': 3 }], ['lute-stand', 8, { 'bark-chip': 8, 'spider-silk': 4 }], ['bed-oak', 9, { 'bark-chip': 14, 'soft-fur': 10, 'iron-lump': 4 }],
  ]),
].filter(r => ITEMS[r.item] && Object.keys(r.needs).every(id => ITEMS[id]));

const CRAFTS = {
  cook: { skill: 'cooking', at: ['stove'], verb: 'Cook', minutes: 30, pose: 'cook', wish: 'cook' },
  brew: { skill: 'alchemy', at: ['cauldron'], verb: 'Brew', minutes: 40, pose: 'cook', wish: 'brew' },
  forge: { skill: 'smithing', at: ['anvil'], verb: 'Forge', minutes: 60, pose: 'work', wish: 'craft' },
  build: { skill: 'handiness', at: ['crate', 'desk'], verb: 'Build', minutes: 60, pose: 'work', wish: 'craft' },
};
const missing = (S, needs) => Object.entries(needs).filter(([id, n]) => (S.bag[id] ?? 0) < n).map(([id, n]) => `${n} ${ITEMS[id].name}`);

function craftAct(kind, r) {
  const c = CRAFTS[kind];
  return {
    name: `${c.verb} ${ITEMS[r.item].name}${r.n > 1 ? ` (${r.n})` : ''}`, at: c.at, pose: c.pose, learn: { [c.skill]: 1 }, need: { fun: 0.05 },
    minutes: S => Math.round((c.minutes + r.level * 4) * (skillLevel(S, c.skill) >= 3 && c.skill !== 'handiness' ? 0.75 : 1)),
    show: S => r.level <= skillLevel(S, c.skill) + 1,
    why(S) {
      if (r.level > skillLevel(S, c.skill)) return `Needs ${LIFE_SKILLS[c.skill].name} level ${r.level}`;
      const short = missing(S, r.needs);
      return short.length ? `Needs ${short.join(', ')}` : null;
    },
    done(S) {
      for (const [id, n] of Object.entries(r.needs)) take(S, id, n);
      const lv = skillLevel(S, c.skill), twice = (c.skill === 'cooking' && lv >= 5 && chance(S, 25)) || (c.skill === 'alchemy' && lv >= 5 && chance(S, lv >= 10 ? 50 : 25));
      give(S, r.item, r.n * (twice ? 2 : 1), true);
      gainLife(S, c.skill, 10 * r.level);
      note(S, `You made ${twice ? 'two helpings of ' : ''}${ITEMS[r.item].name}.`, 'good');
      happen(S, c.wish, { item: r.item });
    },
  };
}

/* ---------------------------------------------------------------- The garden */

const spot = o => `${o.map}:${o.x}:${o.y}`;
const HOURS = 60;
/** What stands on a field: null, or how far along it is (0 to 1), and whether it has water. */
export function plantAt(S, map, x, y) {
  const p = S.life.garden?.[`${map}:${x}:${y}`];
  return p ? { seed: p.seed, crop: ITEMS[p.seed].grows, share: Math.min(1, p.grown / (ITEMS[p.seed].hours * HOURS)), wet: p.wet > S.clock, ripe: p.ripe } : null;
}
function growAll(S, passed) {
  for (const p of Object.values(S.life.garden)) {
    if (p.ripe) continue;
    p.grown += passed * (p.wet > S.clock ? 1 : 0.35) * (skillLevel(S, 'gardening') >= 5 ? 1.25 : 1);
    if (p.grown >= ITEMS[p.seed].hours * HOURS) { p.ripe = true; note(S, `Your ${ITEMS[ITEMS[p.seed].grows].name} is ready to harvest.`, 'good'); }
  }
}
const isField = o => o.owner === 'player';

/* ---------------------------------------------------------------- Things to do */

const quality = o => ITEMS[o.item]?.quality ?? 2;
const wild = o => !MAPS[o.map]?.indoor && o.map !== 'hollowmere';
const washing = S => (skillLevel(S, 'handiness') >= 8 && S.player.map === 'home' ? 2 : 1);

/**
 * name, at: object types, minutes (a number or S => n; 0 is at once), pose: how he looks,
 * need: what each minute gives, learn: life skill xp per minute, until: need that ends it when full,
 * show(S, o): whether it is offered at all, why(S, o): why not now, done(S, o, act): what it brings at the end.
 */
export const ACTS = {
  sleep: {
    name: 'Sleep', at: ['bed'], minutes: 600, pose: 'sleep', until: 'energy',
    need: (S, o) => ({ energy: (0.18 + 0.03 * quality(o)) * byTraits(S, t => t.rest) * (o.map === 'home' && skillLevel(S, 'handiness') >= 5 ? 1.17 : 1) }),
    why: S => (S.life.needs.energy > 85 ? 'He is not tired' : null),
    done(S, o, act) {
      if (S.clock - act.start < 180) return;
      addMoodlet(S, 'rested', 'Slept well', 6 + 3 * quality(o), 600, 'A whole night in a decent bed');
      if (o.map === 'home' && isMarried(S)) addMoodlet(S, 'loved', 'Not alone', 10, 720, 'Someone was there when he woke');
      restore(S, S.player, derive(S, S.player).maxHp, derive(S, S.player).maxSp);
      happen(S, 'sleep', {});
    },
  },
  nap: { name: 'Take a nap', at: ['bed', 'tent', 'hot-spring'], show: (S, o) => o.type !== 'hot-spring' || o.map === 'snowfield', minutes: 90, pose: 'sleep', until: 'energy', need: S => ({ energy: 0.26 * byTraits(S, t => t.rest) }), why: S => (S.life.needs.energy > 80 ? 'He is not tired' : null),
    done(S) { addMoodlet(S, 'nap', 'Power nap', 5, 180, 'Forty winks, all of them good'); happen(S, 'nap', {}); } },
  snack: { name: 'Put together a snack (4 coins)', at: ['counter'], show: (S, o) => o.map === 'home', minutes: 10, pose: 'cook', cost: 4, learn: { cooking: 0.3 }, done(S) { feed(S, 'hunger', 18); } },
  bathe: { name: 'Take a bath', at: ['bath'], minutes: S => 40 / washing(S), pose: 'bathe', until: 'hygiene', need: S => ({ hygiene: 2.4 * washing(S), fun: 0.15 }), why: S => (S.life.needs.hygiene > 95 ? 'He is clean already' : null),
    done(S, o) { addMoodlet(S, 'bath', 'Long soak', 4 + 3 * quality(o), 240, 'Hot water fixes most things'); happen(S, 'bathe', {}); } },
  soak: { name: 'Soak in the hot water', at: ['hot-spring'], minutes: 60, pose: 'bathe', need: { hygiene: 1.6, fun: 0.5, energy: 0.1 }, done(S) { addMoodlet(S, 'soak', 'Boneless', 12, 300, 'The spring took all the knots out'); happen(S, 'bathe', {}); } },
  toilet: { name: 'Use the toilet', at: ['toilet'], minutes: 5, pose: 'sit', need: { bladder: 20 }, why: S => (S.life.needs.bladder > 90 ? 'No need' : null), done(S) { feed(S, 'bladder', 100); } },
  bush: { name: 'Go behind the tree', at: ['tree-big'], show: S => S.life.needs.bladder < 40, minutes: 3, pose: 'idle', done(S) { feed(S, 'bladder', 100); if (S.player.map === 'hollowmere') addMoodlet(S, 'bush', 'Was that seen?', -5, 60, 'The square is not that far away'); } },
  relax: { name: 'Sit and rest', at: ['chair', 'bench', 'tree-big'], minutes: 30, pose: 'sit', need: { fun: 0.35, energy: 0.03 }, done(S) { addMoodlet(S, 'relaxed', 'Unhurried', 5, 120, 'Half an hour of nothing at all'); } },
  read: { name: 'Read for pleasure', at: ['bookcase', 'shelf'], show: (S, o) => o.type === 'bookcase' || o.map === 'library', minutes: 60, pose: 'read', need: S => ({ fun: 0.5 * byTraits(S, t => t.read) }), learn: { charisma: 0.15 }, done(S) { addMoodlet(S, 'story', 'Good story', 6, 180, 'He keeps thinking about the ending'); happen(S, 'read', {}); } },
  write: { name: 'Write a letter to the world', at: ['desk'], minutes: 60, pose: 'read', need: { fun: 0.2 }, learn: { charisma: 0.8 }, done(S) { happen(S, 'read', {}); } },
  tinker: {
    name: 'Mend and sell trinkets', at: ['table', 'crate', 'desk'], show: (S, o) => !wild(o), minutes: 60, pose: 'work', need: { fun: 0.1 }, learn: { handiness: 1 },
    done(S) { const lv = skillLevel(S, 'handiness'), n = between(S, 6, 12) * lv * (lv >= 3 ? 2 : 1); S.coins += n; note(S, `The mended trinkets sold for ${n} coins.`, 'good'); happen(S, 'craft', {}); },
  },
  look: { name: 'Look in the mirror', at: ['mirror'], minutes: 5, pose: 'idle', done(S) { const clean = S.life.needs.hygiene > 50; addMoodlet(S, 'mirror', clean ? 'Looking good' : 'Seen better days', clean ? 6 : -4, 180, clean ? 'The mirror agreed' : 'The mirror was honest'); } },
  speech: { name: 'Practise talking to people', at: ['mirror'], minutes: 45, pose: 'idle', need: { fun: 0.05 }, learn: { charisma: 1 } },
  dress: { name: 'Put on fresh clothes', at: ['wardrobe'], minutes: 5, pose: 'idle', done(S) { feed(S, 'hygiene', 5); addMoodlet(S, 'dressed', 'Well dressed', 5, 480, 'Clean shirt, straight collar'); } },
  play: { name: 'Practise music', at: ['instrument', 'stage'], minutes: 60, pose: 'play', need: { fun: 0.45 }, learn: { music: 1 }, done(S) { happen(S, 'play', {}); } },
  perform: {
    name: 'Perform for the crowd', at: ['stage'], minutes: 60, pose: 'play', need: { fun: 0.4, social: 0.4 }, learn: { music: 1.1, charisma: 0.2 }, why: S => (skillLevel(S, 'music') < 2 ? 'Needs Music level 2' : null),
    done(S) {
      const lv = skillLevel(S, 'music'), n = Math.round((8 + 6 * lv) * (lv >= 10 ? 2 : lv >= 5 ? 1.5 : 1) * (0.8 + rand(S) * 0.6));
      S.coins += n;
      note(S, `They clapped, and there are ${n} coins in the hat.`, 'good');
      addMoodlet(S, 'applause', 'Applause', 10, 240, 'They wanted another one');
      if (lv >= 8) crowd(S, 3);
      happen(S, 'play', {});
    },
  },
  paint: { name: 'Paint', at: ['easel'], minutes: 90, pose: 'work', need: { fun: 0.55 }, learn: { handiness: 0.4, charisma: 0.2 }, done(S) { const n = between(S, 20, 60) + 10 * skillLevel(S, 'handiness'); S.coins += n; note(S, `Somebody liked the picture enough to pay ${n} coins for it.`, 'good'); happen(S, 'craft', {}); } },
  warm: { name: 'Warm your hands', at: ['fireplace', 'brazier'], minutes: 15, pose: 'idle', need: { fun: 0.3 }, done(S) { addMoodlet(S, 'warm', 'Toasty', 5, 180, 'A good fire'); } },
  wish: { name: 'Toss in a coin and make a wish', at: ['fountain'], minutes: 2, pose: 'idle', cost: 1, done(S) { addMoodlet(S, 'coin', chance(S, 20) ? 'Feeling lucky' : 'Hopeful', 5, 240, 'You never know, with fountains'); happen(S, 'coin', {}); } },
  wash: { name: 'Splash your face', at: ['well', 'fountain'], minutes: 5, pose: 'idle', need: { hygiene: 2 }, why: S => (S.life.needs.hygiene > 60 ? 'A splash will not make him any cleaner' : null) },
  pray: { name: 'Pray', at: ['altar', 'pew'], minutes: 30, pose: 'pray', need: { fun: 0.05 }, done(S, o) { addMoodlet(S, 'prayer', 'At peace', Math.round((o.type === 'altar' ? 8 : 6) * byTraits(S, t => t.pray)), 480, 'Somebody listened, or it felt that way'); restore(S, S.player, 0, derive(S, S.player).maxSp * 0.3); happen(S, 'pray', {}); } },
  respects: { name: 'Pay your respects', at: ['grave'], minutes: 10, pose: 'pray', done(S) { addMoodlet(S, 'respects', 'Quiet thoughts', 4, 240, 'It is good that they are remembered'); happen(S, 'pray', {}); } },
  admire: { name: 'Take a good look', at: ['statue', 'plant'], minutes: 5, pose: 'idle', need: { fun: 0.8 } },
  sign: { name: 'Read the sign', at: ['sign'], minutes: 0, done(S, o) { note(S, o.text ?? 'The words have weathered away.'); } },
  train: {
    name: 'Train', at: ['dummy'], minutes: 45, pose: 'train', need: { energy: -0.12, hygiene: -0.15, fun: 0.1 },
    why: S => (S.life.needs.energy < 15 ? 'Too tired to train' : null),
    done(S) { gainExp(S, S.player, Math.ceil(expFor(S.player.lv) * 0.02), Math.ceil(jobExpNow(S) * 0.02)); addMoodlet(S, 'trained', 'Good sweat', 6, 240, 'The dummy lost'); happen(S, 'train', {}); },
  },
  fish: {
    name: 'Fish', at: ['fishing-spot'], minutes: S => 45 - 2 * skillLevel(S, 'fishing'), pose: 'fish', need: { fun: 0.25 }, learn: { fishing: 1 },
    why: (S, o) => (Object.values(ITEMS).some(i => i.kind === 'fish' && i.where.includes(o.map) && i.skill <= skillLevel(S, 'fishing')) ? null : 'The fish here are beyond him, for now'),
    done(S, o) {
      const lv = skillLevel(S, 'fishing'), fish = Object.values(ITEMS).filter(i => i.kind === 'fish' && i.where.includes(o.map) && i.skill <= lv);
      if (!chance(S, lv >= 10 ? 100 : 55 + 3 * lv + (lv >= 3 ? 15 : 0))) return note(S, 'Not a bite. Bram would call that a good day.');
      // The rarer the fish, the seldomer it bites, but a better hand finds it more often.
      const odds = fish.map(f => 1 / (1 + Math.max(0, f.skill * 1.5 - lv * 0.8))), at = rand(S) * odds.reduce((a, b) => a + b, 0);
      let sum = 0;
      const caught = fish[odds.findIndex(w => (sum += w) >= at)] ?? fish[0], n = lv >= 5 && chance(S, 25) ? 2 : 1;
      give(S, caught.id, n, true);
      gainLife(S, 'fishing', 6 * caught.skill);
      note(S, `You caught ${n > 1 ? 'two: ' : 'a fish: '}${caught.name}.`, 'good');
      if (caught.skill >= 7) addMoodlet(S, 'catch', 'What a catch', 12, 480, `A ${caught.name}, and nobody saw it`);
      happen(S, 'fish', { item: caught.id, n });
    },
  },
  water: {
    name: 'Water the plants', at: ['crop'], show: (S, o) => isField(o) && !!S.life.garden[spot(o)] && !S.life.garden[spot(o)].ripe, minutes: 5, pose: 'farm', learn: { gardening: 1.5 }, why: (S, o) => (S.life.garden[spot(o)].wet > S.clock ? 'It has had its water' : null),
    done(S, o) { S.life.garden[spot(o)].wet = S.clock + DAY * (skillLevel(S, 'gardening') >= 7 ? 2 : 1); },
  },
  harvest: {
    name: 'Harvest', at: ['crop'], show: (S, o) => isField(o) && !!S.life.garden[spot(o)]?.ripe, minutes: 10, pose: 'farm', learn: { gardening: 2 },
    done(S, o) {
      const { seed } = S.life.garden[spot(o)], crop = ITEMS[seed].grows, lv = skillLevel(S, 'gardening'), n = between(S, 2, 3) + (lv >= 3 ? 1 : 0) + (lv >= 10 ? 2 : 0);
      delete S.life.garden[spot(o)];
      give(S, crop, n, true);
      gainLife(S, 'gardening', ITEMS[seed].hours);
      note(S, `You harvested ${n} ${ITEMS[crop].name}.`, 'good');
      happen(S, 'harvest', { item: crop, n });
    },
  },
  dig: { name: 'Dig it up', at: ['crop'], show: (S, o) => isField(o) && !!S.life.garden[spot(o)] && !S.life.garden[spot(o)].ripe, minutes: 5, pose: 'farm', done(S, o) { delete S.life.garden[spot(o)]; } },
  search: {
    name: 'Search it', at: ['chest', 'crate', 'barrel', 'wreck'], show: (S, o) => wild(o), minutes: 5, pose: 'work', why: (S, o) => (S.life.searched[spot(o)] === day(S) ? 'He has been through it today' : null),
    done(S, o) {
      S.life.searched[spot(o)] = day(S);
      const lv = MAPS[o.map].lv?.[0] ?? 1, rich = o.type === 'chest' || o.type === 'wreck' ? 2 : 1;
      if (chance(S, 25)) return note(S, 'Dust, and a very surprised moth.');
      const finds = Object.values(ITEMS).filter(i => ['material', 'loot', 'use'].includes(i.kind) && i.price <= 30 + lv * 12 * rich), found = pick(S, finds);
      const coins = between(S, 2, 6 + lv) * rich;
      S.coins += coins;
      give(S, found.id, 1, true);
      note(S, `You found ${found.name} and ${coins} coins.`, 'good');
    },
  },
  work: {
    name: 'Go to work', at: ['dummy', 'desk', 'bookcase', 'stove', 'counter', 'crop', 'fishing-spot', 'stall', 'stage', 'instrument'],
    show(S, o) { const c = CAREERS[S.life.career?.id]; return !!c && c.at.includes(o.type) && c.maps.includes(o.map); },
    minutes(S) { const c = CAREERS[S.life.career.id]; return Math.max(1, Math.round((c.from + c.hours - hour(S)) * 60)); },
    need: { energy: -0.03, fun: -0.02, social: 0.06 }, why: S => whyNoShift(S, CAREERS[S.life.career.id]),
    done: (S, o, act) => endShift(S, act),
  },
  quit: { name: 'Hand in your notice', at: ['board'], show: S => !!S.life.career, minutes: 0, done(S) { note(S, `You no longer work as a ${CAREERS[S.life.career.id].name.toLowerCase()}.`); S.life.career = null; } },
};

/** Acts that come in many kinds: 'cook:bread', 'plant:turnip-seed', 'study:music', 'join:guard'. */
for (const [kind, c] of Object.entries(CRAFTS)) for (const r of RECIPES) if (r.skill === c.skill) ACTS[`${kind}:${r.item}`] = craftAct(kind, r);
for (const seed of Object.values(ITEMS).filter(i => i.kind === 'seed')) ACTS[`plant:${seed.id}`] = {
  name: `Plant ${seed.name}`, at: ['crop'], show: (S, o) => isField(o) && !S.life.garden[spot(o)] && (S.bag[seed.id] ?? 0) > 0, minutes: 10, pose: 'farm', learn: { gardening: 1.5 },
  done(S, o) { if (take(S, seed.id)) S.life.garden[spot(o)] = { seed: seed.id, grown: 0, wet: S.clock + DAY / 2, ripe: false }; },
};
for (const [id, s] of Object.entries(LIFE_SKILLS)) ACTS[`study:${id}`] = {
  name: `Study ${s.name.toLowerCase()} from a book`, at: ['bookcase'], minutes: 60, pose: 'read', need: { fun: -0.02 }, learn: { [id]: 0.8 },
  why: S => (skillLevel(S, id) >= 5 ? 'Books have nothing more to teach him about it' : null), done(S) { happen(S, 'read', {}); },
};
for (const [id, c] of Object.entries(CAREERS)) ACTS[`join:${id}`] = {
  name: `Sign up: ${c.name}`, at: ['board'], show: S => S.life.career?.id !== id, minutes: 0,
  why: S => (S.life.career ? 'He has a job already' : null),
  done(S) {
    S.life.career = { id, rank: 0, perf: 0, last: 0, missed: 0, since: day(S) + 1 };
    note(S, `You start as ${c.ranks[0]}. Be at ${c.where} at ${c.from}:00, except on ${c.off.map(d => WEEK[d]).join(' and ')}.`, 'good');
  },
};
const FIELD_OF_FARM = 'That is somebody else\'s field';

const jobExpNow = S => jobExpFor(CLASSES[S.player.job].tier, S.player.jobLv) || 0;
const value = (thing, S, o) => (typeof thing === 'function' ? thing(S, o) : thing);
const slim = (S, o) => ({ type: o.type, x: o.x, y: o.y, map: o.map ?? S.player.map, ...(o.item && { item: o.item }), ...(o.owner && { owner: o.owner }), ...(o.text && { text: o.text }) });

function whyNot(S, act, o) {
  const why = act.why?.(S, o);
  if (why) return why;
  return act.cost > S.coins ? `Costs ${act.cost} coins` : null;
}

/** Everything he could do with this thing, and why not when he can't. */
export function actionsFor(S, object) {
  const o = slim(S, object), list = [];
  for (const [id, act] of Object.entries(ACTS)) {
    if (!act.at.includes(o.type) || (act.show && !act.show(S, o))) continue;
    const why = whyNot(S, act, o);
    list.push({ id, name: act.name, ok: !why, why, minutes: value(act.minutes, S, o) });
  }
  if (o.type === 'crop' && o.owner === 'juniper') list.push({ id: 'none', name: 'Look at the rows', ok: false, why: FIELD_OF_FARM, minutes: 0 });
  return list;
}

/** Begins an act. Returns null, or why not. */
export function startAct(S, id, object) {
  const act = ACTS[id], o = slim(S, object);
  if (!act || !act.at.includes(o.type) || (act.show && !act.show(S, o))) return 'He can\'t do that here';
  if (!alive(S.player)) return 'Not now';
  const why = whyNot(S, act, o);
  if (why) return why;
  if (S.life.act) stopAct(S);
  if (act.cost) S.coins -= act.cost;
  const minutesNeeded = value(act.minutes, S, o);
  if (!minutesNeeded) { act.done(S, o, { start: S.clock }); return null; }
  const pose = id === 'work' ? CAREERS[S.life.career.id].pose : act.pose;
  begin(S, { id, name: act.name, object: o, start: S.clock, until: S.clock + minutesNeeded, pose });
  return null;
}
function begin(S, act) {
  S.life.act = act;
  S.player.path = [];
  S.player.target = null;
  S.player.act = act.pose;
}

/** Leaves off early: what each minute gave stays, what comes at the end does not. A shift pays for the hours worked. */
export function stopAct(S) {
  const act = S.life.act;
  if (!act) return;
  S.life.act = null;
  if (S.player.act === act.pose) S.player.act = 'idle';
  if (act.id === 'work' && S.life.career && S.clock - act.start >= 60) endShift(S, act);
  if (act.id === 'sleep') ACTS.sleep.done(S, act.object, act);
}

function stepAct(S, passed) {
  const act = S.life.act;
  if (!act) return;
  if (!alive(S.player) || S.player.map !== act.object.map) return stopAct(S);
  if (S.mobs.some(m => m.target === S.player.id)) { note(S, 'Something is after you!', 'bad'); return stopAct(S); }
  const def = ACTS[act.id];
  for (const [need, n] of Object.entries(value(def?.need, S, act.object) ?? RESCUE[act.id] ?? {})) S.life.needs[need] = clamp(S.life.needs[need] + n * passed, 0, 100);
  for (const [skill, n] of Object.entries(def?.learn ?? {})) gainLife(S, skill, n * passed);
  if (act.id === 'work') for (const skill of CAREERS[S.life.career.id].skills) gainLife(S, skill, 0.35 * passed);
  if (S.clock < act.until && !(def?.until && S.life.needs[def.until] >= 99.5)) return;
  S.life.act = null;
  if (S.player.act === act.pose) S.player.act = 'idle';
  // The ingredients may have been used up or the career lost meanwhile.
  if (act.id !== 'work' && def?.why && !['sleep', 'nap', 'bathe', 'toilet', 'wash'].includes(act.id) && def.why(S, act.object)) return;
  def?.done?.(S, act.object, act);
}

/* ---------------------------------------------------------------- When it all gets too much */

const RESCUE = { recover: { energy: 0.35, hunger: 0.3 } };

/** He never dies of his needs: somebody finds him, and he wakes in the infirmary a few hours later. */
function collapse(S, cause) {
  const bed = PLACES['chapel-infirmary'], fee = Math.min(60, Math.floor(S.coins * 0.1));
  stopAct(S);
  S.coins -= fee;
  moveTo(S, bed.map, bed.x + 0.5, bed.y + 0.5);
  Object.assign(S.life.needs, { energy: Math.max(S.life.needs.energy, 25), hunger: Math.max(S.life.needs.hunger, 30), bladder: 80 });
  begin(S, { id: 'recover', name: 'Coming round in the infirmary', object: { type: 'bed', x: bed.x, y: bed.y, map: bed.map }, start: S.clock, until: S.clock + 180, pose: 'sleep' });
  addMoodlet(S, 'collapsed', 'Collapsed', -12, 480, cause === 'energy' ? 'He ran himself into the ground' : 'He forgot to eat');
  note(S, `You collapsed from ${cause === 'energy' ? 'exhaustion' : 'hunger'}. Someone carried you to the infirmary, and ${fee} coins went into the alms box.`, 'bad');
  happen(S, 'collapse', { cause });
}

function accident(S) {
  S.life.needs.bladder = 100;
  S.life.needs.hygiene = Math.max(0, S.life.needs.hygiene - 40);
  addMoodlet(S, 'accident', 'Mortified', -25, 360, 'There was no toilet in sight');
  note(S, 'You didn\'t make it in time.', 'bad');
  crowd(S, -2);
}

/* ---------------------------------------------------------------- Wishes */

const W = (id, name, on, n, value, test) => [id, { id, name, on, n, value, test }];
/** Small wishes: `on` is what has to happen (see happen), `n` how often, `value` how glad it makes him. */
export const WISHES = Object.fromEntries([
  W('hunt', 'Beat 10 monsters', 'kill', 10, 10), W('boss', 'Bring down a great beast', 'kill', 1, 25, d => d.boss), W('levelup', 'Reach the next level', 'level', 1, 12), W('quest', 'Finish a quest', 'quest', 1, 14), W('explore', 'See somewhere new', 'explore', 1, 15),
  W('cook', 'Cook something', 'cook', 1, 8), W('feast', 'Eat 3 good meals', 'eat', 3, 8), W('fish', 'Catch 3 fish', 'fish', 3, 10), W('harvest', 'Bring in a harvest', 'harvest', 1, 10), W('brew', 'Brew a potion', 'brew', 1, 10), W('craft', 'Make something with your hands', 'craft', 1, 10),
  W('read', 'Read or study for a while', 'read', 1, 7), W('pray', 'Find a quiet moment to pray', 'pray', 1, 7), W('soak', 'Have a long bath', 'bathe', 1, 7), W('play', 'Play some music', 'play', 1, 8), W('nap', 'Take a nap', 'nap', 1, 6), W('train', 'Work out on a dummy', 'train', 1, 8), W('coin', 'Toss a coin into the fountain', 'coin', 1, 5),
  W('talk', 'Talk with 5 people', 'talk', 5, 8), W('meet', 'Meet someone new', 'meet', 1, 9), W('joke', 'Make someone laugh', 'laugh', 1, 7), W('gift', 'Give a gift that is truly liked', 'gift', 1, 10, d => d.liked), W('flirt', 'Flirt, and have it returned', 'flirt', 1, 9), W('date', 'Go on a good date', 'date', 1, 18, d => d.score >= 40), W('kiss', 'Share a kiss', 'kiss', 1, 14),
  W('friend', 'Grow closer to someone', 'stage', 1, 14), W('work', 'Do a day\'s work', 'work', 1, 9, (d, S) => !!S.life.career), W('promote', 'Get promoted', 'promote', 1, 20), W('skill', 'Improve a life skill', 'lifeskill', 1, 12), W('furnish', 'Put something new in the house', 'furnish', 1, 10),
]);
/** Wishes that make no sense yet are not offered. */
const FITS = { work: S => !!S.life.career, promote: S => !!S.life.career, kiss: S => Object.values(S.social).some(r => r.love >= 35), date: S => Object.values(S.social).some(r => r.love >= 20), boss: S => S.player.lv >= 12, meet: S => Object.keys(PEOPLE).some(id => !S.social[id]?.met) };

/** One great wish for the whole game: `now(S)` counts towards `n`. */
export const LIFETIME = {
  legend: { name: 'A name in the songs', text: 'Reach level 70.', n: 70, now: S => S.player.lv },
  hunter: { name: 'Shield of the valley', text: 'Beat 2,000 monsters.', n: 2000, now: S => S.flags.kills ?? 0 },
  love: { name: 'The love of a lifetime', text: 'Marry, and make her glad of it: 100 love as husband and wife.', n: 100, now: S => Math.floor(Math.max(0, ...Object.values(S.social).filter(r => r.tie === 'married').map(r => r.love))) },
  beloved: { name: 'Heart of the town', text: 'Have 6 best friends.', n: 6, now: S => Object.values(S.social).filter(r => r.friend >= 80).length },
  master: { name: 'Jack of every trade', text: 'Bring all 8 life skills to level 6.', n: 8, now: S => Object.values(S.life.skills).filter(s => s.lv >= 6).length },
  career: { name: 'To the top', text: 'Reach the highest rank of a career.', n: 8, now: S => (S.life.career ? S.life.career.rank + 1 : 0) },
  fortune: { name: 'A chest that won\'t close', text: 'Have 100,000 coins at once.', n: 100000, now: S => S.coins },
  explorer: { name: 'Every road there is', text: 'Set foot on every map.', n: Object.keys(MAPS).length, now: S => Object.keys(S.flags).filter(f => f.startsWith('been:')).length },
};
const LIFETIME_BONUS = { str: 2, agi: 2, vit: 2, int: 2, dex: 2, luk: 2 };
const PROMISES = 3, OFFERS = 5;

function newWishes(S) {
  const L = S.life, kept = L.wishes.filter(w => w.promised && w.until > S.clock), wants = traitsOf(S).flatMap(t => t.wants ?? []);
  const pool = Object.values(WISHES).filter(w => (FITS[w.id]?.(S) ?? true) && !kept.some(k => k.id === w.id));
  while (kept.length < OFFERS + Math.min(PROMISES, kept.filter(w => w.promised).length) && pool.length) {
    // What suits his nature comes up three times as often.
    const bowl = pool.flatMap(w => (wants.includes(w.on) || wants.includes(w.id) ? [w, w, w] : [w])), wish = pick(S, bowl);
    pool.splice(pool.indexOf(wish), 1);
    kept.push({ id: wish.id, count: 0, promised: false, until: S.clock + DAY });
  }
  L.wishes = kept;
}

/** The great wish first, then today's small ones. Promised ones stay for three days. */
export function wishes(S) {
  const L = S.life, great = LIFETIME[L.lifetime.id];
  return [
    { id: L.lifetime.id, lifetime: true, name: great.name, text: great.text, count: Math.min(great.n, great.now(S)), n: great.n, promised: true, done: L.lifetime.done, until: null, value: 0 },
    ...L.wishes.filter(w => !w.promised || w.until > S.clock).map(w => { const { name, n, value: joy } = WISHES[w.id]; return { id: w.id, lifetime: false, name, text: name, count: w.count, n, promised: w.promised, done: false, until: w.until, value: joy }; }),
  ];
}

/** He sets his heart on a wish. Only promised wishes count. Returns null, or why not. */
export function promise(S, id) {
  const wish = S.life.wishes.find(w => w.id === id);
  if (!wish) return 'He no longer wishes for that';
  if (wish.promised) return 'He has promised himself that already';
  if (S.life.wishes.filter(w => w.promised && w.until > S.clock).length >= PROMISES) return `No more than ${PROMISES} promises at a time`;
  wish.promised = true;
  wish.until = S.clock + 3 * DAY;
  return null;
}

/** Moodlets for what the world reports. */
const NEWS = {
  quest: ['quest', 'Job well done', 10, 480, 'Someone is better off for it'],
  explore: ['explore', 'New horizons', 8, 300, 'He had never been here before'],
  defeat: ['defeat', 'Beaten', -14, 480, 'It knocked him flat'],
  furnish: ['furnish', 'Homemaking', 6, 300, 'The room looks better already'],
  level: ['level', 'Stronger', 10, 480, 'He can feel the difference'],
};

/**
 * Something has happened. From the world: kill { monster, lv, boss }, item, explore { map }, quest { quest, giver }, furnish { item }, defeat.
 * From the life sim itself: level, eat, sleep, nap, cook, brew, craft, fish, harvest, read, pray, bathe, play, train, coin, work, promote,
 * lifeskill, collapse, talk, meet, laugh, flirt, kiss, gift, date, stage, steady, married.
 */
export function happen(S, kind, data = {}) {
  const L = S.life;
  if (!L.wishes) return;
  if (NEWS[kind]) addMoodlet(S, ...NEWS[kind]);
  if (kind === 'kill') {
    L.needs.fun = clamp(L.needs.fun + 0.5, 0, 100);
    if (data.boss) addMoodlet(S, 'slayer', 'Giant slayer', 25, DAY, 'They will sing about this one');
  }
  for (const w of [...L.wishes]) {
    const wish = WISHES[w.id];
    if (!w.promised || w.until <= S.clock || wish.on !== kind || (wish.test && !wish.test(data, S))) continue;
    w.count += data.n ?? 1;
    if (w.count < wish.n) continue;
    L.wishes.splice(L.wishes.indexOf(w), 1);
    const p = S.player, coins = 20 + wish.value * (2 + Math.floor(p.lv / 4));
    S.coins += coins;
    note(S, `Wish come true: ${wish.name}. ${coins} coins, and a good feeling.`, 'good');
    addMoodlet(S, 'wish', 'Wish come true', wish.value, 600, wish.name);
    gainExp(S, p, Math.ceil(expFor(p.lv) * 0.03), Math.ceil(jobExpNow(S) * 0.03));
  }
  heard(S, kind, data);
}

function checkLifetime(S) {
  const mine = S.life.lifetime, great = LIFETIME[mine.id];
  if (mine.done || great.now(S) < great.n) return;
  mine.done = true;
  S.coins += 5000;
  note(S, `The wish of a lifetime has come true: ${great.name}. 5000 coins, and +2 to everything, for good.`, 'love');
  emit(S, { t: 'emote', who: S.player.id, e: 'star' });
}

/* ---------------------------------------------------------------- Beginning, and every minute */

export function newLife(S, { traits = [], wish } = {}) {
  const chosen = [];
  for (const id of traits) if (TRAITS[id] && !chosen.includes(id) && !chosen.some(t => TRAITS[t].opposite === id || TRAITS[id].opposite === t) && chosen.length < 5) chosen.push(id);
  const life = {
    at: Math.floor(S.clock), day: day(S), lv: S.player.lv, needs: { hunger: 70, energy: 90, hygiene: 85, bladder: 80, social: 60, fun: 70 }, traits: chosen,
    moodlets: [{ id: 'fresh-start', name: 'Fresh start', value: 15, until: S.clock + DAY, text: 'New town, new door key' }], skills: Object.fromEntries(Object.keys(LIFE_SKILLS).map(id => [id, { lv: 1, xp: 0 }])),
    career: null, act: null, garden: {}, wishes: [], lifetime: { id: LIFETIME[wish] ? wish : 'legend', done: false }, searched: {},
  };
  newWishes({ seed: S.seed, clock: S.clock, player: S.player, social: {}, life });
  return life;
}

/** The world calls this once a minute. After a jump in time it catches up. */
export function minuteLife(S) {
  const L = S.life, now = Math.floor(S.clock), passed = clamp(now - L.at, 1, 600), asleep = L.act?.pose === 'sleep';
  L.at = now;
  for (const [id, need] of Object.entries(NEEDS)) {
    if (asleep && id === 'energy') continue;
    L.needs[id] = clamp(L.needs[id] - need.drop * passed * (asleep ? ASLEEP : 1) * byTraits(S, t => t.needs?.[id]), 0, 100);
  }
  if (L.moodlets.some(m => m.until <= S.clock)) L.moodlets = L.moodlets.filter(m => m.until > S.clock);
  growAll(S, passed);
  stepAct(S, passed);
  if (S.player.lv > L.lv) happen(S, 'level', { lv: S.player.lv });
  L.lv = S.player.lv;
  if (day(S) !== L.day) {
    L.day = day(S);
    checkWork(S);
    newWishes(S);
    L.searched = {};
  }
  if (now % 60 === 0) checkLifetime(S);
  if (!alive(S.player)) return;
  if (asleep && L.act?.id !== 'recover' && Math.min(L.needs.bladder, L.needs.hunger) < 8) {
    note(S, L.needs.bladder < L.needs.hunger ? 'You wake up in a hurry: the bathroom cannot wait.' : 'You wake up. Your stomach is louder than the birds.', 'bad');
    stopAct(S);
  }
  if (L.needs.bladder <= 0) accident(S);
  if (L.act?.id !== 'recover') {
    if (L.needs.energy <= 0) collapse(S, 'energy');
    else if (L.needs.hunger <= 0) collapse(S, 'hunger');
  }
}

/* ---------------------------------------------------------------- The townspeople's days */

/** What a schedule says, as a pose from PLACES or one of the player's. Anything else falls back on the place itself. */
const POSES = { sleep: 'sleep', work: 'work', cook: 'cook', read: 'read', play: 'play', perform: 'play', pray: 'pray', bathe: 'bathe', train: 'train', fish: 'fish', guard: 'guard', garden: 'farm', brew: 'cook', shop: 'idle', walk: 'idle' };
const FREE = new Set(['relax', 'chat', 'drink', 'eat', 'read', 'walk', 'play', 'shop']);

/** The line of someone's schedule that counts now. */
export function scheduled(S, id) {
  const who = PEOPLE[id], today = day(S), now = hour(S);
  const list = who.visit && today % who.visit.every === who.visit.on ? who.visit.schedule : who.weekend && (today - 1) % 7 >= 5 ? who.weekend : who.schedule;
  let entry = list[0];
  for (const e of list) if (e.from <= now) entry = e; else break;
  return entry;
}

/** Where someone should be right now. `doing` is the plain word for it. Always a place that exists. */
export function placeOf(S, id) {
  const elsewhere = socialPlace(S, id);
  let { place, act } = elsewhere ?? scheduled(S, id);
  const mine = S.social[id];
  if (!elsewhere && mine) {
    if (mine.tie === 'married') {
      // A wife sleeps and spends her evenings at home, and keeps her own work and friends.
      if (act === 'sleep') place = 'home-bed';
      else if (PLACES[place].hidden || (hour(S) >= 19 && FREE.has(act))) place = 'home-guest1';
    } else if (mine.sad > S.clock && FREE.has(act)) { place = PEOPLE[id].home; act = 'sleep'; }
  }
  const at = PLACES[place];
  return { place, act: at.act === 'sit' && FREE.has(act) && act !== 'read' ? 'sit' : POSES[act] ?? (FREE.has(act) ? 'idle' : at.act), doing: act };
}

const WEAPON_OF = {
  novice: 'dagger', merchant: 'axe', swordsman: 'spear', knight: 'greatsword', crusader: 'sword', mage: 'staff', wizard: 'staff', sage: 'staff', archer: 'bow', hunter: 'bow', bard: 'instrument',
  acolyte: 'mace', priest: 'mace', monk: 'knuckle', thief: 'dagger', assassin: 'katar', rogue: 'dagger', blacksmith: 'axe', alchemist: 'axe',
};
const TWO_HANDED = new Set(['greatsword', 'spear', 'bow', 'staff', 'katar', 'axe', 'instrument']);

/** Everyone, as actors, where their first morning has them. Companions come armed for their level. */
export function newPeople(S) {
  const people = {};
  for (const who of Object.values(PEOPLE)) {
    const { tier } = CLASSES[who.job], jobLv = clamp(tier === 2 ? who.lv - 40 : tier === 1 ? who.lv - 8 : who.lv, 1, CLASSES[who.job].maxJob);
    const p = {
      id: who.id, kind: 'person', name: who.name, map: PLACES[who.home].map, x: PLACES[who.home].x + 0.5, y: PLACES[who.home].y + 0.5, dir: 0, hp: 1, sp: 1, lv: who.lv,
      stats: { ...who.stats }, statPoints: 0, skillPoints: (tier === 2 ? 49 : 0) + (tier ? 9 : 0) + jobLv - 1, job: who.job, jobLv, exp: 0, jobExp: 0, skills: {}, equip: {}, look: who.look, female: who.female,
      effects: [], cast: null, busyUntil: 0, nextHit: 0, cooldowns: {}, target: null, path: [], act: 'idle', hidden: true, place: who.home,
    };
    people[who.id] = p;
    if (who.joins) arm(S, p);
  }
  // Skills and health need to see the finished world, but the world is not finished yet.
  const world = { ...S, people };
  for (const p of Object.values(people)) {
    autoBuild(world, p);
    const { maxHp, maxSp } = derive(world, p);
    Object.assign(p, { hp: maxHp, sp: maxSp });
  }
  return people;
}

/** The best he or she can use in each slot. */
function arm(S, p) {
  for (const slot of ['weapon', 'shield', 'armour', 'cloak', 'shoes']) {
    if (slot === 'shield' && TWO_HANDED.has(WEAPON_OF[p.job])) continue;
    const best = Object.values(ITEMS).filter(i => i.kind === 'gear' && i.slot === slot && i.lv <= p.lv && (!i.jobs || i.jobs.includes(p.job)) && (slot !== 'weapon' || i.weapon === WEAPON_OF[p.job])).sort((a, b) => b.lv - a.lv)[0];
    if (!best) continue;
    const uid = 'g' + S.nextId++;
    S.gear[uid] = { item: best.id, refine: 0, cards: [] };
    p.equip[slot] = uid;
  }
}

/** Ready to print: 'Wednesday, day 3, 14:05'. */
export const dateText = S => `${weekdayName(S)}, day ${day(S)}, ${String(Math.floor(hour(S))).padStart(2, '0')}:${String(Math.floor(minutes(S) % 60)).padStart(2, '0')}`;
