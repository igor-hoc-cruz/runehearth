/** The life sim: people, talk, love, needs, work and wishes. Bots play it for weeks to see that it holds together. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, clamp, day, hour } from '../js/state.js';
import { ITEMS } from '../js/data/items.js';
import { MAPS, PLACES } from '../js/data/maps.js';
import { CLASSES } from '../js/data/classes.js';
import { PEOPLE, TRAITS } from '../js/data/people.js';
import { BY_TRAIT, OWN, SHARED, TASTES, YOU } from '../js/data/talk.js';
import { statPointsAt, statCost } from '../js/rules/combat.js';
import * as W from '../js/world.js';
import * as L from '../js/rules/life.js';
import * as So from '../js/rules/social.js';

const look = { skin: '#e8b58c', hair: '#5a3a28', hairStyle: 'short', eyes: '#3a5a8a', outfit: 'novice', colour: '#8a9ab0', colour2: '#d8c8a0', extras: [], height: 1 };
const fresh = (seed = 7, traits = [], wish) => W.newGame({ name: 'Aren', look, traits, seed, wish });
const women = Object.values(PEOPLE).filter(p => p.female), men = Object.values(PEOPLE).filter(p => !p.female);

/** Time without walking or monsters: everyone is simply where their day has them. */
function pass(S, minutes, each) {
  for (let i = 0; i < minutes; i++) {
    S.clock += 1;
    for (const p of Object.values(S.people)) if (!S.party.includes(p.id)) {
      const { place, act } = L.placeOf(S, p.id), at = PLACES[place];
      Object.assign(p, { map: at.map, x: at.x + 0.5, y: at.y + 0.5, hidden: !!at.hidden, act });
    }
    L.minuteLife(S);
    So.minuteSocial(S);
    each?.();
    S.fx = [];
  }
}
const until = (S, h) => pass(S, Math.max(1, Math.round(((h - hour(S) + 24) % 24) * 60)));
const goTo = (S, id) => Object.assign(S.player, { map: S.people[id].map, x: S.people[id].x + 1, y: S.people[id].y });
const comfortable = S => { for (const need in S.life.needs) S.life.needs[need] = 80; };
const object = (map, type, more = () => true) => ({ ...MAPS[map].objects.find(o => o.type === type && more(o)), map });
const clean = (text, about) => {
  assert.ok(typeof text === 'string' && text.length > 0, `${about}: empty`);
  assert.ok(!/undefined|null|NaN|\{|\}|\[object|\u2014/.test(text), `${about}: ${text}`);
};
const plain = (value, path = 'S') => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') return assert.ok(Number.isFinite(value), `${path} is ${value}`);
  assert.ok(typeof value === 'object' && [Object.prototype, Array.prototype].includes(Object.getPrototypeOf(value)), `${path} is not plain`);
  for (const [k, v] of Object.entries(value)) plain(v, `${path}.${k}`);
};

/* ---------------------------------------------------------------- People and words */

test('28 grown people, each with a full life', () => {
  assert.equal(women.length, 20);
  assert.equal(men.length, 8);
  assert.ok(Object.keys(TRAITS).length >= 40);
  for (const t of Object.values(TRAITS)) if (t.opposite) assert.equal(TRAITS[t.opposite].opposite, t.id, t.id);
  for (const p of Object.values(PEOPLE)) {
    assert.ok(p.age >= 20, p.id);
    assert.ok(p.traits.length >= 3 && p.traits.length <= 5 && p.traits.every(t => TRAITS[t] && !p.traits.includes(TRAITS[t].opposite)), p.id);
    assert.ok(PLACES[p.home], p.id);
    assert.ok(p.look.height >= 0.9 && p.look.height <= 1.12, p.id);
    for (const item of p.loves) assert.equal(So.taste(p.id, item), 3, `${p.id} loves ${item}`);
    for (const tag of [...p.likes, ...p.hates]) {
      assert.ok(TASTES[tag], tag);
      assert.ok(Object.keys(ITEMS).some(i => !['gear', 'card'].includes(ITEMS[i].kind) && So.tagsOf(i).includes(tag)), `nothing is ${tag}`);
    }
    for (const other of p.friends) assert.ok(PEOPLE[other] && other !== p.id, `${p.id}: ${other}`);
    // No more stat points than a player of that level has had.
    const spent = Object.values(p.stats).reduce((sum, v) => { for (let i = 1; i < v; i++) sum += statCost(i); return sum; }, 0);
    assert.ok(spent <= statPointsAt(p.lv) && spent > statPointsAt(p.lv) - 14, `${p.id}: ${spent} of ${statPointsAt(p.lv)}`);
  }
  const jobs = new Set(Object.values(PEOPLE).filter(p => p.joins).map(p => p.job));
  assert.ok(Object.values(PEOPLE).filter(p => p.joins).length >= 14);
  for (const role of [['knight', 'crusader', 'swordsman'], ['priest', 'acolyte'], ['wizard', 'sage', 'mage'], ['hunter', 'archer'], ['assassin', 'rogue', 'thief'], ['bard'], ['monk'], ['blacksmith', 'alchemist']]) assert.ok(role.some(j => jobs.has(j)), role.join());
  for (const job of jobs) assert.ok(CLASSES[job]);
});

test('every schedule covers the whole day with places that exist', () => {
  for (const p of Object.values(PEOPLE)) for (const list of [p.schedule, p.weekend, p.visit?.schedule].filter(Boolean)) {
    assert.equal(list[0].from, 0, p.id);
    list.forEach((e, i) => {
      assert.ok(PLACES[e.place], `${p.id}: ${e.place}`);
      assert.ok(e.act && e.from < 24 && (!i || e.from > list[i - 1].from), `${p.id} at ${e.from}`);
      if (PLACES[e.place].hidden) assert.equal(e.act, 'sleep', `${p.id} hides to ${e.act}`);
    });
    const asleep = list.reduce((sum, e, i) => sum + (e.act === 'sleep' ? (list[i + 1]?.from ?? 24) - e.from : 0), 0);
    assert.ok(asleep >= 5 && asleep <= 12, `${p.id} sleeps ${asleep} hours`);
  }
  const S = fresh(), town = new Set();
  pass(S, 14 * DAY, () => { for (const p of Object.values(S.people)) if (!p.hidden && p.map === 'hollowmere') town.add(p.id); });
  assert.equal(town.size, 28, `never in town: ${Object.keys(PEOPLE).filter(id => !town.has(id))}`);
});

test('everyone has a voice of their own, and every line can be used', () => {
  const used = new Set(['meet', 'hello', 'helloLove', 'helloCold', 'chat', 'work', 'past', 'passion', 'night', 'morning', 'weather', 'date', 'kiss', 'steady', 'vow', 'home', 'jealous', 'breakup', 'quest', 'call', 'battle', 'battleWin', 'best', 'hurt', 'sorry', 'giftLove', 'giftLike', 'giftHate', 'reveal', 'caught', 'argue', 'stale']);
  for (const d of Object.values(So.INTERACTIONS)) for (const k of [d.yes, d.no].flat()) if (k) used.add(k);
  for (const p of Object.values(PEOPLE)) {
    const lines = Object.values(OWN[p.id]).flat();
    assert.ok(new Set(lines).size >= (p.female ? 25 : 12), `${p.id}: ${lines.length}`);
    if (p.joins) assert.ok(OWN[p.id].battle, `${p.id} fights in silence`);
    for (const k of Object.keys(OWN[p.id])) assert.ok(used.has(k), `${p.id}.${k} is never said`);
    if (!p.female) for (const k of ['flirtYes', 'kiss', 'proposeYes', 'date']) assert.ok(!OWN[p.id][k]);
  }
  for (const t of Object.keys(TRAITS)) { assert.ok(BY_TRAIT[t]?.reveal?.length, t); for (const k of Object.keys(BY_TRAIT[t])) assert.ok(used.has(k), `${t}.${k} is never said`); }
  for (const book of [...Object.values(OWN), ...Object.values(BY_TRAIT), SHARED, YOU]) for (const text of Object.values(book).flat()) assert.ok(!/\u2014|undefined/.test(text) && !/\{(?!name\}|thing\}|place\}|other\}|news\})/.test(text), text);
  const all = Object.values(OWN).flatMap(o => Object.values(o).flat());
  assert.equal(new Set(all).size, all.length, 'two people say the same thing');
});

/* ---------------------------------------------------------------- Talking */

/** Puts everything in place that an interaction asks for. */
function ready(S, id, def, good) {
  const r = S.social[id], n = def.need ?? {}, { town } = S.social;
  Object.assign(r, { met: true, friend: good ? 95 : Math.max(n.friend ?? 0, 0), love: good ? 98 : n.love ?? 0, tie: n.tie ? n.tie[0] : null, since: -10, dates: good ? 3 : 0, dated: 0, no: {}, stale: {}, busy: 0, feel: good ? 20 : -20, strikes: good ? 0 : 2, memories: [] });
  if (!PEOPLE[id].female) r.love = 0;
  Object.assign(town, { date: null, plan: null, invite: null, wedding: null });
  S.party = n.inParty ? [id] : [];
  Object.assign(S.people[id], { act: 'idle', hidden: false, map: S.player.map });
  if (n.onDate) town.date = { who: id, spot: 'pond', place: 'park-bench1', since: S.clock, by: 0, until: S.clock + 100, score: 0, n: 0, away: 0 };
  if (n.invited) town.invite = { who: id, spot: 'pond', until: S.clock + 60 };
  if (n.atAltar) { town.wedding = { who: id, at: S.clock, guests: [], told: true }; S.player.map = S.people[id].map = 'chapel'; }
  if (n.item) S.bag[n.item] = 1;
  if (def.spot) S.player.map = S.people[id].map = PLACES[So.SPOTS[def.spot].place].map;
  S.life.skills.music.lv = 5;
}

test('every interaction can be reached and is answered by everyone, for better and for worse', () => {
  assert.ok(Object.values(So.INTERACTIONS).filter(d => !d.spot).length >= 45);
  for (const id of Object.keys(PEOPLE)) {
    const S = fresh(3);
    S.clock = 12 * 60 + 30; // half past eight in the evening: dark, and every place is open
    let offered = 0;
    for (const def of Object.values(So.INTERACTIONS)) {
      assert.ok(def.spot || YOU[def.id], `he has no words for ${def.id}`);
      const seen = new Set(), love = def.as?.includes('romantic');
      for (let i = 0; i < 40 && seen.size < 2; i++) {
        S.player.map = 'hollowmere';
        ready(S, id, def, i % 2 === 0);
        if (def.spot === 'training') S.clock = 9 * 60;
        const option = So.socialOptions(S, id).find(o => o.id === def.id);
        if (!option) break;
        assert.ok(option.ok, `${id} ${def.id}: ${option.why}`);
        const a = So.interact(S, id, def.id);
        clean(a.you, `${id} ${def.id} you`);
        clean(a.reply, `${id} ${def.id}`);
        for (const e of S.fx) if (e.text) clean(e.text, `${id} ${def.id} event`);
        S.fx = [];
        assert.ok(Number.isFinite(a.friend) && Number.isFinite(a.love));
        seen.add(a.accepted);
        S.clock = 12 * 60 + 30;
      }
      if (seen.size) offered++;
      if (love || def.group === 'romantic') assert.equal(seen.size > 0, PEOPLE[id].female, `${id} ${def.id}`);
      else if (!def.need?.joins && !def.need?.tie && !def.need?.onDate && !def.need?.invited && !def.need?.atAltar && !def.need?.noWedding) assert.ok(seen.size, `${id} never gets ${def.id}`);
      if (seen.size && def.firm && def.id !== 'join-party') assert.equal(seen.size, 2, `${id} always gives the same answer to ${def.id}`);
    }
    assert.ok(offered >= (PEOPLE[id].female ? 55 : 28), `${id}: ${offered}`);
  }
});

test('gifts are taken by taste, and a ring is not a gift', () => {
  for (const p of Object.values(PEOPLE)) {
    const S = fresh();
    S.social[p.id].met = true;
    S.people[p.id].act = 'idle';
    const hated = Object.keys(ITEMS).find(i => !['gear', 'card'].includes(ITEMS[i].kind) && So.taste(p.id, i) === -1);
    S.bag = { [p.loves[0]]: 1, [hated]: 1, 'promise-ring': 1 };
    const a = So.gift(S, p.id, p.loves[0]), b = So.gift(S, p.id, hated), c = So.gift(S, p.id, 'promise-ring');
    assert.ok(a.accepted && a.friend > 3 && (!p.female || a.love > 0), p.id);
    assert.ok(!b.accepted && b.friend < 0, `${p.id}: ${hated}`);
    assert.ok(!c.accepted && S.bag['promise-ring'] === 1);
    for (const x of [a, b, c]) { clean(x.you, p.id); clean(x.reply, p.id); }
    assert.ok(!So.gift(S, p.id, p.loves[0]).accepted, 'gone from the bag');
  }
});

/* ---------------------------------------------------------------- Love */

const TALK = ['listen', 'get-to-know', 'ask-past', 'passion', 'ask-likes', 'compliment', 'story', 'advice', 'encourage', 'ask-work', 'ask-day', 'hug', 'secret', 'chat', 'joke'];
const LOVE = ['say-love', 'kiss', 'cuddle', 'serenade', 'dance', 'sweet', 'hold-hands', 'flirt', 'admire', 'gaze', 'kiss-hand'];

/** A visit by someone who takes a hint: a few exchanges, nothing twice. */
function visit(S, id, moves) {
  goTo(S, id);
  let love = true, refused = 0;
  for (let i = 0; i < moves && refused < 3; i++) {
    const open = So.socialOptions(S, id).filter(o => o.ok).map(o => o.id), r = S.social[id], stale = x => r.stale[x]?.until > S.clock;
    const first = ['go-steady', 'propose', 'plan-wedding'].find(x => open.includes(x) && (x !== 'propose' || (r.love > 84 && r.friend > 58 && day(S) - r.since >= 4)) && (x !== 'go-steady' || (r.love > 60 && r.friend > 38 && r.dates)));
    const turn = love ? [...LOVE, ...TALK] : [...TALK, ...LOVE];
    const what = !r.met || (i === 0 && !stale('greet')) ? 'greet' : first ?? (r.feel < -10 && open.includes('apologise') && !stale('apologise') ? 'apologise' : turn.find(x => open.includes(x) && !stale(x)));
    if (!what) return;
    if (!So.interact(S, id, what).accepted) refused++;
    love = !love;
    pass(S, 3);
  }
}

/** Two visits a day, a small gift every other day, and an evening out when she likes. Returns the day of the wedding. */
function court(S, id, days) {
  const p = PEOPLE[id];
  for (let d = 0; d < days; d++) {
    for (const h of [11, 15]) {
      until(S, h);
      comfortable(S);
      if (S.people[id].act === 'sleep' || S.people[id].hidden) continue;
      visit(S, id, 7);
      if (h === 15 && d % 2 && S.social[id].met) { const item = p.loves[(d >> 1) % 2]; S.bag[item] = 1; So.gift(S, id, item); }
      const { wedding } = S.social.town;
      if (wedding?.who === id && S.clock >= wedding.at - 5) {
        S.player.map = 'chapel';
        pass(S, 5);
        assert.equal(S.people[id].map, 'chapel', `${id} is at her own wedding`);
        const vow = So.interact(S, id, 'wed');
        assert.ok(vow.accepted, vow.reply);
        return day(S);
      }
    }
    until(S, 18);
    if (S.people[id].hidden || S.people[id].act === 'sleep') continue;
    goTo(S, id);
    const spots = So.socialOptions(S, id).filter(o => o.ok && o.id.startsWith('date:')).map(o => o.id.slice(5)).sort((a, b) => fit(id, b) - fit(id, a));
    if (d % 2 || !spots.length || !So.interact(S, id, `date:${spots[0]}`).accepted) continue;
    S.player.map = PLACES[So.SPOTS[spots[0]].place].map;
    pass(S, 2);
    visit(S, id, 6);
    for (const x of ['share-meal', 'toast', 'stars']) if (So.socialOptions(S, id).some(o => o.id === x && o.ok)) So.interact(S, id, x);
    if (S.social.town.date) So.interact(S, id, 'end-date');
  }
  return null;
}
const fit = (id, s) => PEOPLE[id].traits.filter(t => So.SPOTS[s].suits.includes(t)).length - 2 * PEOPLE[id].traits.filter(t => So.SPOTS[s].dull.includes(t)).length;

test('every woman can be courted from stranger to wife by kindness, in a few weeks', () => {
  const took = {};
  for (const p of women) {
    const S = fresh(21);
    S.bag['promise-ring'] = 1;
    const wed = court(S, p.id, 45), r = So.relation(S, p.id);
    assert.ok(wed, `${p.id} after 45 days: ${r.stage}, friend ${r.friend.toFixed()}, love ${r.love.toFixed()}, dates ${r.dates}, feel ${r.feel.toFixed()}`);
    assert.ok(wed >= 10, `${p.id} married after ${wed} days: too easy`);
    assert.equal(r.stage, 'wife');
    assert.equal(S.bag['promise-ring'], undefined);
    took[p.id] = wed;
    // She lives with him now, and still has a day of her own.
    const places = new Set();
    pass(S, 3 * DAY, () => places.add(S.people[p.id].map));
    assert.ok(places.has('home') && places.size > 1, `${p.id}: ${[...places]}`);
    plain(S);
  }
  const days = Object.values(took).sort((a, b) => a - b);
  console.log(`day of the wedding: ${Object.entries(took).map(e => e.join(' ')).join(', ')}; median ${days[10]}`);
});

test('treated badly, she says no, and asking again does not help', () => {
  for (const p of women) {
    const S = fresh(4), r = S.social[p.id];
    until(S, 14);
    goTo(S, p.id);
    So.interact(S, p.id, 'greet');
    Object.assign(r, { friend: 70, love: 90, tie: 'steady', since: -9, dates: 5 });
    S.people[p.id].act = 'idle';
    S.bag['promise-ring'] = 1;
    for (const x of ['insult', 'mock', 'argue']) assert.ok(!So.interact(S, p.id, x).accepted);
    if (r.tie) {
      assert.ok(!So.interact(S, p.id, 'kiss').accepted, `${p.id} kisses who insulted her`);
      assert.ok(!So.interact(S, p.id, 'propose').accepted, p.id);
    }
    assert.equal(S.bag['promise-ring'], 1);
    // However often he asks, the answer stays no.
    for (let i = 0; i < 30; i++) for (const x of ['kiss', 'propose', 'cuddle', 'stay-night']) assert.ok(!So.interact(S, p.id, x).accepted, `${p.id} ${x}`);
    assert.notEqual(r.tie, 'engaged');
  }
});

test('a stranger can\'t rush anyone', () => {
  for (const p of women) {
    const S = fresh(9);
    until(S, 12);
    S.people[p.id].act = 'idle';
    goTo(S, p.id);
    for (let i = 0; i < 80; i++) for (const o of So.socialOptions(S, p.id).filter(o => o.ok && o.group === 'romantic')) So.interact(S, p.id, o.id);
    assert.ok(So.interact(S, p.id, 'greet') && S.social[p.id].love < 45, `${p.id}: love ${S.social[p.id].love}`);
  }
});

test('men become best friends, and nothing more is offered', () => {
  for (const p of men) {
    const S = fresh(5);
    for (let d = 0; d < 40 && S.social[p.id].friend < 80; d++) for (const h of [10, 15, 19]) {
      until(S, h);
      comfortable(S);
      if (S.people[p.id].act === 'sleep') continue;
      visit(S, p.id, 7);
      assert.ok(!So.socialOptions(S, p.id).some(o => o.group === 'romantic' || o.id.startsWith('date:') || o.id === 'propose'));
    }
    assert.equal(So.relation(S, p.id).stage, 'bestfriend', `${p.id}: ${S.social[p.id].friend}`);
    assert.equal(S.social[p.id].love, 0);
    assert.ok(day(S) >= 4, `${p.id}: best friends on day ${day(S)}`);
  }
});

test('a sweetheart who sees him flirt is hurt, and more so by her nature', () => {
  const cost = {};
  for (const id of ['zahra', 'coralie']) {
    const S = fresh(8), r = S.social[id];
    Object.assign(r, { met: true, friend: 60, love: 70, tie: 'steady', since: 1 });
    Object.assign(S.social.mira, { met: true, friend: 60, love: 60 });
    S.player.map = 'tavern';
    for (const who of [id, 'mira']) Object.assign(S.people[who], { map: 'tavern', x: S.player.x + 1, y: S.player.y, hidden: false, act: 'idle' });
    assert.ok(So.interact(S, 'mira', 'hold-hands').accepted);
    cost[id] = 70 - r.love;
    assert.ok(cost[id] > 0 && r.memories.some(m => m.what === 'jealous'), id);
    if (id === 'zahra') { for (let i = 0; i < 4; i++) { S.social.mira.stale = {}; So.interact(S, 'mira', 'hold-hands'); } assert.equal(r.tie, 'ex', 'she does not stay for all of it'); }
  }
  assert.ok(cost.zahra > 2 * cost.coralie, JSON.stringify(cost));
});

test('she hears of it even when she was not there', () => {
  let heard = 0;
  for (let seed = 0; seed < 12; seed++) {
    const S = fresh(seed);
    Object.assign(S.social.odette, { met: true, friend: 60, love: 80, tie: 'steady', since: 1, last: 9e9 });
    Object.assign(S.social.mira, { met: true, friend: 70, love: 70 });
    S.player.map = 'tavern';
    for (const who of ['mira', 'corvin', 'hal', 'bram', 'coralie', 'aldous']) Object.assign(S.people[who], { map: 'tavern', x: S.player.x + 1, y: S.player.y, hidden: false, act: 'idle' });
    for (let i = 0; i < 4; i++) { S.social.mira.stale = {}; S.social.mira.busy = 0; So.interact(S, 'mira', 'hold-hands'); }
    pass(S, DAY);
    if (S.social.odette.memories.some(m => m.what === 'jealous')) heard++;
  }
  assert.ok(heard >= 5, `${heard} of 12`);
});

test('dates: kept, forgotten, and walked out of', () => {
  const S = fresh(12), r = S.social.odette;
  Object.assign(r, { met: true, friend: 60, love: 40 });
  for (let i = 0; i < 20 && !S.social.town.plan; i++) { r.no = {}; r.stale = {}; r.busy = 0; S.people.odette.act = 'idle'; So.interact(S, 'odette', 'plan-date'); }
  const { plan } = S.social.town;
  assert.ok(plan);
  S.clock = plan.at - 25;
  S.player.map = 'home';
  pass(S, 3);
  assert.equal(L.placeOf(S, 'odette').place, plan.place, 'she is there early');
  const love = r.love;
  pass(S, 120);
  assert.equal(S.social.town.plan, null);
  assert.ok(r.love < love && r.memories[0].what === 'forgotten');

  Object.assign(r, { love: 60, feel: 0, dated: 0, no: {}, stale: {} });
  S.clock = Math.ceil(S.clock / DAY) * DAY + 6 * 60;
  pass(S, 1);
  S.people.odette.act = 'idle';
  S.people.odette.map = 'library';
  for (let i = 0; i < 20 && !S.social.town.date; i++) { r.no = {}; So.interact(S, 'odette', 'date:library'); }
  S.player.map = 'library';
  pass(S, 2);
  assert.ok(S.social.town.date.since);
  S.player.map = 'home';
  pass(S, 40);
  assert.equal(S.social.town.date, null);
  assert.ok(r.memories.some(m => m.what === 'date' && /disaster/.test(m.text)));
});

test('no to one date is no to all of them for now', () => {
  const S = fresh(14), r = S.social.mira;
  S.clock = 6 * 60;
  Object.assign(r, { met: true, friend: 30, love: 20, feel: -60 });
  Object.assign(S.people.mira, { map: 'tavern', act: 'idle', hidden: false });
  S.player.map = 'tavern';
  const open = () => So.socialOptions(S, 'mira').filter(o => o.ok && (o.id.startsWith('date:') || o.id === 'plan-date')).length;
  assert.ok(open() >= 4);
  let asked = 0;
  while (So.interact(S, 'mira', 'date:pond').accepted && asked++ < 30) Object.assign(S.social.town, { date: null });
  assert.equal(open(), 0);
  assert.ok(!So.interact(S, 'mira', 'date:square').accepted);
});

test('a bride left at the altar leaves', () => {
  const S = fresh(13), r = S.social.juniper;
  Object.assign(r, { met: true, friend: 90, love: 95, tie: 'engaged', since: 1 });
  assert.ok(So.interact(S, 'juniper', 'plan-wedding').accepted);
  assert.ok(!So.socialOptions(S, 'juniper').some(o => o.id === 'wed'));
  pass(S, 2 * DAY + 600);
  assert.equal(r.tie, 'ex');
  assert.ok(r.memories.some(m => m.what === 'jilted'));
  assert.ok(!So.socialOptions(S, 'juniper').some(o => o.group === 'romantic'), 'no flirting with someone just left');
  Object.assign(r, { friend: 40, feel: 10, since: -5, strikes: 0, sad: 0 });
  S.people.juniper.act = 'idle';
  assert.ok(So.interact(S, 'juniper', 'make-up').accepted);
  assert.equal(r.tie, null);
});

test('companions: two at most, closer with every fight', () => {
  const S = fresh(6);
  for (const id of ['hal', 'rowan', 'wren']) { Object.assign(S.social[id], { met: true, friend: 62 }); Object.assign(S.people[id], { act: 'idle', map: S.player.map }); }
  assert.ok(So.interact(S, 'hal', 'join-party').accepted);
  assert.ok(So.interact(S, 'rowan', 'join-party').accepted);
  assert.ok(!So.interact(S, 'wren', 'join-party').accepted);
  assert.deepEqual(S.party, ['hal', 'rowan']);
  const before = S.social.rowan.friend;
  for (let i = 0; i < 200; i++) L.happen(S, 'kill', { monster: 'dewblob', lv: 1, boss: false });
  const gained = S.social.rowan.friend - before;
  assert.ok(gained > 2 && gained <= 9, `${gained} in a day`);
  So.interact(S, 'hal', 'leave-party');
  assert.deepEqual(S.party, ['rowan']);
});

/* ---------------------------------------------------------------- Daily life */

test('thirty days of looking after himself, by the acts the game offers', () => {
  const S = fresh(31, ['foodie', 'bookworm', 'handy', 'cheerful', 'neat']);
  S.coins = 2000;
  const care = [['energy', 25, 'home', 'bed', 'sleep'], ['bladder', 30, 'home', 'toilet', 'toilet'], ['hunger', 40, 'home', 'counter', 'snack'], ['hygiene', 35, 'home', 'bath', 'bathe'], ['fun', 35, 'home', 'bookcase', 'read']];
  let mood = 0, falls = 0;
  pass(S, 30 * DAY, () => {
    for (const [need, v] of Object.entries(S.life.needs)) assert.ok(v >= 0 && v <= 100, `${need} ${v}`);
    for (const e of S.fx) if (/collapsed|in time/.test(e.text ?? '')) falls++;
    mood += L.mood(S).value;
    if (S.life.act) return;
    for (const [need, low, map, type, act] of care) if (S.life.needs[need] < low) {
      S.player.map = map;
      assert.equal(L.startAct(S, act, object(map, type)), null, act);
      return;
    }
    if (S.life.needs.social < 40) S.life.needs.social = 70; // the talking is tested elsewhere
  });
  assert.equal(falls, 0);
  assert.ok(mood / (30 * DAY) > 10, `average mood ${mood / (30 * DAY)}`);
  plain(S);
});

test('neglect ends in the infirmary, not in death', () => {
  const S = fresh(32);
  let collapsed = 0;
  pass(S, 30 * DAY, () => {
    for (const v of Object.values(S.life.needs)) assert.ok(v >= 0 && v <= 100);
    if (S.fx.some(e => /collapsed/.test(e.text ?? ''))) { collapsed++; assert.equal(S.player.map, PLACES['chapel-infirmary'].map); assert.equal(S.life.act.id, 'recover'); }
  });
  assert.ok(collapsed > 5);
  assert.ok(S.player.hp > 0 && S.coins >= 0);
  assert.ok(L.moodBonus(S).atkPct >= -8);
});

test('every act starts, ends and gives what it says; a stopped one gives no result', () => {
  const missing = [];
  for (const [id, act] of Object.entries(L.ACTS)) {
    const S = fresh(40);
    S.coins = 500;
    for (const s of Object.values(S.life.skills)) s.lv = 9;
    if (id.startsWith('study')) for (const s of Object.values(S.life.skills)) s.lv = 2;
    for (const need in S.life.needs) S.life.needs[need] = 30;
    const craft = L.RECIPES.find(r => id.endsWith(`:${r.item}`) && /^(cook|brew|forge|build):/.test(id));
    if (craft) { S.life.skills[craft.skill].lv = 10; Object.assign(S.bag, craft.needs); }
    if (id.startsWith('plant:')) S.bag[id.slice(6)] = 1;
    if (id === 'work' || id === 'quit') S.life.career = { id: 'scholar', rank: 0, perf: 0, last: 0, missed: 0, since: 1 };
    S.clock = 60; // 09:00 on a Monday
    let where = null;
    for (const map of Object.values(MAPS)) for (const o of map.objects) {
      if (where || !act.at.includes(o.type) || (['crop'].includes(o.type) && o.owner !== 'player')) continue;
      S.player.map = map.id;
      if (o.type === 'crop' && ['water', 'dig', 'harvest'].includes(id)) S.life.garden = { [`${map.id}:${o.x}:${o.y}`]: { seed: 'turnip-seed', grown: 10, wet: 0, ripe: id === 'harvest' } };
      if (L.actionsFor(S, o).some(a => a.id === id && a.ok)) where = { ...o, map: map.id };
    }
    // Things only sold as furniture stand at home.
    if (!where) { const item = Object.values(ITEMS).find(i => act.at.includes(i.object)); if (item) { S.player.map = 'home'; const o = { type: item.object, item: item.id, x: 3, y: 3, w: 1, h: 1 }; if (L.actionsFor(S, o).some(a => a.id === id && a.ok)) where = o; } }
    if (!where) { missing.push(id); continue; }
    for (const a of L.actionsFor(S, where)) { clean(a.name, a.id); assert.ok(a.ok || a.why, a.id); }
    const copy = structuredClone(S), before = JSON.stringify([S.bag, S.coins, S.life.moodlets, S.life.skills, S.life.garden, S.life.career, S.fx, S.gear, S.life.needs]);
    assert.equal(L.startAct(S, id, where), null, id);
    if (S.life.act) {
      const { until: end, start } = S.life.act;
      assert.ok(end > start && Number.isFinite(end), id);
      S.mobs = [];
      const notes = [];
      for (let i = 0; i < 700 && S.life.act; i++) { S.clock += 1; L.minuteLife(S); }
      assert.equal(S.life.act, null, `${id} never ends`);
      assert.equal(S.player.act, 'idle', id);
      for (const e of [...S.fx, ...notes]) if (e.text) clean(e.text, id);
      if (craft) assert.ok(S.bag[craft.item] > 0 || Object.values(S.gear).some(g => g.item === craft.item && !Object.values(S.people).some(p => Object.values(p.equip).some(u => S.gear[u] === g))), `${id} made nothing`);
      if (craft) for (const need of Object.keys(craft.needs)) if (need !== craft.item) assert.ok(!S.bag[need], `${id} left ${need}`);
      for (const [need, n] of Object.entries(typeof act.need === 'function' ? act.need(S, where) : act.need ?? {})) if (n > 0.2) assert.ok(S.life.needs[need] > 30, `${id}: ${need}`);
      for (const skill of Object.keys(act.learn ?? {})) assert.ok(S.life.skills[skill].xp > 0 || S.life.skills[skill].lv > 9, `${id}: ${skill}`);

      // The same again, but called away after two minutes.
      const T = copy;
      L.startAct(T, id, where);
      T.clock += 2;
      L.minuteLife(T);
      if (T.life.act) L.stopAct(T);
      assert.equal(T.life.act, null);
      if (craft) assert.deepEqual(Object.keys(craft.needs).map(k => T.bag[k]), Object.values(craft.needs), `${id} ate the ingredients`);
      if (id === 'work') assert.equal(T.coins, 500, 'no pay for two minutes');
    }
    assert.notEqual(JSON.stringify([S.bag, S.coins, S.life.moodlets, S.life.skills, S.life.garden, S.life.career, S.fx, S.gear, S.life.needs]), before, `${id} does nothing`);
    plain(S);
  }
  assert.deepEqual(missing, [], 'acts nobody can ever do');
});

test('a garden: planted, watered, ripe, harvested', () => {
  const S = fresh(41), plot = object('hollowmere', 'crop', o => o.owner === 'player');
  S.player.map = 'hollowmere';
  S.bag['turnip-seed'] = 1;
  const act = id => { assert.equal(L.startAct(S, id, plot), null, id); while (S.life.act) { S.clock += 1; L.minuteLife(S); comfortable(S); } };
  act('plant:turnip-seed');
  assert.ok(!L.actionsFor(S, plot).some(a => a.id === 'harvest'));
  let days = 0;
  while (!L.plantAt(S, plot.map, plot.x, plot.y).ripe) { if (!L.plantAt(S, plot.map, plot.x, plot.y).wet) act('water'); for (let i = 0; i < DAY; i++) { S.clock += 1; L.minuteLife(S); comfortable(S); } days++; assert.ok(days < 5); }
  act('harvest');
  assert.ok(S.bag.turnip >= 2);
  assert.equal(L.plantAt(S, plot.map, plot.x, plot.y), null);
});

test('careers: shifts are paid, good work is promoted, absence is noticed', () => {
  for (const [id, c] of Object.entries(L.CAREERS)) {
    const S = fresh(50), place = object(c.maps[0], c.at[0]);
    assert.equal(c.ranks.length, 8);
    const board = object('guildhall', 'board');
    S.player.map = 'guildhall';
    assert.equal(L.startAct(S, `join:${id}`, board), null);
    let shifts = 0;
    for (let d = 0; d < 90 && S.life.career?.rank < 7; d++) {
      for (const s of Object.values(S.life.skills)) s.lv = Math.min(10, Math.max(s.lv, 1 + Math.floor(d / 6)));
      S.player.lv = Math.min(99, 1 + d * 2);
      until(S, c.from + 0.1);
      comfortable(S);
      S.player.map = place.map;
      const coins = S.coins;
      if (L.startAct(S, 'work', place)) continue;
      assert.match(L.startAct(S, 'work', { ...place, type: 'bed' }) ?? '', /can't/);
      pass(S, c.hours * 60 + 5, () => comfortable(S));
      assert.ok(S.coins > coins, id);
      shifts++;
      assert.match(L.startAct(S, 'work', place), /shift|late/i);
    }
    assert.equal(S.life.career?.rank, 7, `${id} after ${shifts} shifts`);
    assert.equal(L.careerInfo(S).next, null);
    pass(S, 9 * DAY, () => comfortable(S));
    assert.equal(S.life.career, null, 'nobody is paid for staying in bed');
  }
});

test('wishes: promised, fulfilled, rewarded; and the great one', () => {
  const S = fresh(60, [], 'fortune');
  assert.ok(L.wishes(S)[0].lifetime);
  assert.equal(L.wishes(S).length, 6);
  S.life.wishes = [{ id: 'cook', count: 0, promised: false, until: 9e9 }, { id: 'hunt', count: 0, promised: false, until: 9e9 }];
  const coins = S.coins;
  L.happen(S, 'cook', {});
  assert.equal(S.coins, coins, 'only promises count');
  assert.equal(L.promise(S, 'cook'), null);
  assert.ok(L.promise(S, 'cook'));
  assert.ok(L.promise(S, 'nonsense'));
  L.happen(S, 'cook', {});
  assert.ok(S.coins > coins && !S.life.wishes.some(w => w.id === 'cook'));
  assert.ok(L.mood(S).moodlets.some(m => m.id === 'wish'));
  S.coins = 100000;
  pass(S, 61);
  assert.ok(S.life.lifetime.done);
  assert.equal(L.moodBonus(S).str, 2);
  for (const id of Object.keys(L.LIFETIME)) assert.ok(Number.isFinite(L.LIFETIME[id].now(S)), id);
  for (const w of Object.values(L.WISHES)) clean(w.name, w.id);
});

test('traits change real numbers', () => {
  const kinds = ['needs', 'learn', 'cheer', 'gives', 'takes', 'bond', 'jealous', 'heals', 'bonus', 'work', 'rest', 'dirt', 'read', 'meal', 'hours', 'outside', 'indoors', 'fades', 'pay', 'pray', 'stale'];
  for (const t of Object.values(TRAITS)) assert.ok(kinds.some(k => t[k] !== undefined), t.id);
  const loss = traits => { const S = fresh(1, traits); pass(S, 300); return S.life.needs; };
  assert.ok(loss(['neat']).hygiene > loss([]).hygiene);
  assert.ok(loss(['outgoing']).social < loss([]).social);
  const S = fresh(1, ['musical']), T = fresh(1);
  for (const X of [S, T]) L.gainLife(X, 'music', 50);
  assert.ok(S.life.skills.music.xp > T.life.skills.music.xp);
  assert.deepEqual(fresh(1, ['neat', 'messy', 'neat', 'nonsense', 'brave']).life.traits, ['neat', 'brave']);
  assert.ok(L.moodBonus(fresh(1, ['brave'])).atkPct > L.moodBonus(fresh(1)).atkPct);
});

/* ---------------------------------------------------------------- The whole */

test('the same seed tells the same story, a save goes on where it was, and S stays plain', () => {
  const play = S => { for (let d = 0; d < 6; d++) for (const id of ['mira', 'odette', 'hal']) { until(S, 12 + d % 5); comfortable(S); if (S.people[id].act !== 'sleep') visit(S, id, 5); } return JSON.stringify(S); };
  const a = play(fresh(77)), b = play(fresh(77));
  assert.equal(a, b);
  assert.notEqual(a, play(fresh(78)));
  const S = JSON.parse(a), T = JSON.parse(a);
  plain(S);
  assert.equal(play(S), play(T));
});

test('in the real world, with walking: two days pass and people call out to him', () => {
  const S = fresh(90), at = PLACES['square-bench1'];
  W.moveTo(S, at.map, at.x + 0.5, at.y + 0.5);
  for (const id in S.social) if (PEOPLE[id]) Object.assign(S.social[id], { met: true, friend: 40 });
  let said = 0;
  for (let i = 0; i < 2 * DAY * 20; i++) {
    if (i % 200 === 0) comfortable(S);
    W.step(S);
    for (const e of S.fx) if (e.t === 'say') { said++; clean(e.text, e.who); }
    S.fx = [];
  }
  assert.ok(said >= 3 && said < 80, `${said} times`);
  plain(S);
  assert.ok(clamp(S.life.needs.fun, 0, 100) === S.life.needs.fun);
});
