/**
 * How every class fares, for tuning by eye.
 *   node test/balance.mjs [seconds] [class,class]     alone, against monsters of his own level
 *   node test/balance.mjs [seconds] [class,class] up  the same against monsters some ten levels above him
 *   node test/balance.mjs bosses [class,class]        every boss at its own level: with two companions and tonics, and alone
 * The bot spends points by the class's own plan, wears shop-level gear, uses the skill that hurts most per second,
 * sits down when hurt or out of SP, and drinks nothing except against bosses. Everything runs through js/world.js.
 */
import { DT, alive, distance } from '../js/state.js';
import * as W from '../js/world.js';
import { MAPS } from '../js/data/maps.js';
import { MONSTERS } from '../js/data/monsters.js';
import { ITEMS } from '../js/data/items.js';
import { CLASSES } from '../js/data/classes.js';
import { SKILLS } from '../js/data/skills.js';
import * as C from '../js/rules/combat.js';

const [first = '240', names, mode] = process.argv.slice(2), bosses = first === 'bosses', seconds = +first || 240;
const only = names && names !== 'all' ? names.split(',') : null, SEEDS = bosses ? [5, 6, 7] : [5, 6, 7, 8, 9], BEAT = 0.25;
const SLOTS = ['weapon', 'shield', 'armour', 'cloak', 'shoes', 'head', 'ring', 'charm'];
const avg = ([a, b]) => (a + b) / 2;

/* ---------------------------------------------------------------- A character of a level */

/** Points and skills as if he had come all this way, and the best that shops and ordinary monsters give at his level. */
function raise(S, a, job, lv, jobLv) {
  const { from, tier } = CLASSES[job];
  Object.assign(a, { job: 'novice', lv, jobLv: 10, stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }, statPoints: 0, skillPoints: 9, skills: {}, equip: {} });
  C.autoBuild(S, a);
  const grow = (id, to) => {
    C.changeClass(S, a, id);
    a.jobLv = to;
    a.skillPoints += to - 1;
    C.autoBuild(S, a);
  };
  if (tier === 2) grow(from, 40);
  a.statPoints = C.statPointsAt(lv);
  grow(job, jobLv);
  const worth = () => { // mages care for other things than swordsmen
    const d = C.derive(S, a), caster = ['mage', 'acolyte'].includes(from ?? '') && job !== 'monk' || ['mage', 'acolyte'].includes(job);
    return (caster ? avg(d.matk) * 4 : (avg(d.atk) + d.flatAtk) * (1 + d.crit / 200) / d.delay) * (1 + d.def / 100) * (1 + d.maxHp / 20000);
  };
  for (const slot of SLOTS) {
    let best = worth();
    for (const i of Object.values(ITEMS)) {
      if (i.kind !== 'gear' || i.slot !== slot || (i.lv ?? 1) > lv || (job === 'bard' && slot === 'weapon' && i.weapon !== 'instrument')) continue;
      if (i.element && i.element !== 'neutral') continue; // half the monsters of a map would shrug it off
      const uid = 'g' + S.nextId++, before = { ...a.equip };
      S.gear[uid] = { item: i.id, refine: lv > 30 ? 4 : 0, cards: [] };
      if (C.equip(S, a, uid) === null) {
        const value = worth();
        if (value > best) { best = value; delete S.gear[before[slot]]; continue; }
      }
      a.equip = before;
      delete S.gear[uid];
    }
  }
  const { maxHp, maxSp } = C.derive(S, a);
  Object.assign(a, { hp: maxHp, sp: maxSp });
}

function hero(job, lv, jobLv, seed) {
  const S = W.newGame({ name: 'Bot', look: {}, seed });
  S.bag = {};
  for (const uid of Object.values(S.player.equip)) delete S.gear[uid];
  raise(S, S.player, job, lv, jobLv);
  if (ITEMS[S.gear[S.player.equip.weapon]?.item]?.weapon === 'bow') S.bag[lv < 20 ? 'arrow' : 'arrow-iron'] = 900;
  return S;
}

/* ---------------------------------------------------------------- A player who knows his skills */

/** Damage and seconds one use would take, roughly. */
function guess(S, p, foe, id) {
  const d = C.derive(S, p), e = C.derive(S, foe), k = id && SKILLS[id], lv = p.skills[id], f = k ? k.fx(lv) : { hit: { pct: 100 } };
  const z = f.zone, pulses = z ? (z.every ? Math.min((z.seconds / z.every) | 0, z.hits ?? 99, Math.ceil(5 / z.every)) : 1) : 1, does = z ?? f;
  const el = v => v ?? k?.element, bite = kind => C.elementPercent(kind, e.armour.element, e.armour.lv) / 100;
  let damage = 0;
  if (does.hit) {
    const h = does.hit, times = h.perSphere ? 5 : h.bySize ? 2 : h.n ?? 1, pct = h.max ? (h.pct + h.max) / 2 : h.pct;
    const size = d.bonus.noSize ? 1 : C.SIZE_TABLE[d.weapon][['small', 'medium', 'large'].indexOf(e.size)] / 100;
    let n = (d.statusAtk + avg(d.weaponAtk) * size) * pct / 100;
    if (!h.noDef) n = n * (1 - e.def / 100) - e.softDef;
    if (!id) n *= 1 + (d.bonus.double ?? 0) / 100 + (d.bonus.triple ? 0.4 : 0) + (d.bonus.offhand ?? 0) / 150;
    n = Math.max(1, n + d.flatAtk + (h.flat ?? 0)) * times * (h.sure ? 1 : C.hitChance(S, p, foe, h.acc) / 100);
    damage += n * bite(el(h.el) ?? d.element);
  }
  if (does.magic) damage += Math.max(1, avg(d.matk) * does.magic.pct / 100 * (1 - e.mdef / 100) - e.softMdef) * (does.magic.n ?? 1) * bite(el(does.magic.el) ?? 'neutral');
  if (does.misc) {
    const { base = 0, per = {}, n = 1 } = does.misc;
    damage += Object.entries(per).reduce((sum, [s, v]) => sum + v * (s === 'lv' ? p.lv : s === 'foeVit' ? e.stats.vit : d.stats[s]), base) * n * bite(el(does.misc.el) ?? 'neutral');
  }
  const crowd = k?.area ? S.mobs.filter(m => m.target && distance(m, foe) <= k.area).length || 1 : 1;
  const time = k ? C.castTime(S, p, id, lv) + Math.max(k.delay(lv) * (1 - (d.bonus.delayPct ?? 0) / 100), k.type === 'attack' ? d.delay : 0.3) : d.delay;
  return { damage: damage * pulses, value: Math.min(damage * pulses, foe.hp) * crowd / Math.max(time, z ? 1 : 0) };
}

const GOOD = new Set(['buff', 'toggle']), HARM = new Set(['attack', 'magic', 'ground', 'summon', 'debuff']);
const WALK = new Set(['Too far away', 'Something is in the way']); // the order itself walks him into reach
/** What he does next against this foe: an order for the world. */
function choose(S, p, foe) {
  const { maxHp, maxSp } = C.derive(S, p);
  const can = (id, target) => C.canUse(S, p, id, target) === null, aimed = (id, foe) => ({ foe: foe.id, ground: { x: foe.x, y: foe.y }, self: null, friend: 'player' })[SKILLS[id].target];
  for (const id of Object.keys(p.skills)) {
    const k = SKILLS[id], f = k.type !== 'passive' && k.fx(p.skills[id]);
    if (!f || !['self', 'friend'].includes(k.target)) continue;
    if (k.type === 'heal' ? (!f.heal && !f.healPct) || p.hp > maxHp * 0.6 : !GOOD.has(k.type) || f.unseen || f.drain || (f.gather ? (p.effects.find(e => e.id === id)?.power ?? 0) >= 3 : C.hasEffect(p, id))) continue;
    if (k.group && p.effects.some(e => SKILLS[e.id]?.group === k.group)) continue;
    if (f.bonus?.weaponEl && C.elementPercent(f.bonus.weaponEl, C.derive(S, foe).armour.element, C.derive(S, foe).armour.lv) <= 100) continue;
    if (k.type === 'heal' && ((f.heal?.base ?? 0) + Object.entries(f.heal?.per ?? {}).reduce((sum, [s, v]) => sum + v * (s === 'lv' ? p.lv : p.stats[s]), 0)) < maxHp * 0.2) continue;
    if (f.aegis && p.hp > maxHp * 0.6) continue;
    if (f.coins > 0 && f.coins > S.coins || k.sp(p.skills[id]) > maxSp * 0.3) continue;
    if (can(id, k.target === 'self' ? null : 'player')) return { do: 'skill', skill: id, target: k.target === 'self' ? null : 'player' };
  }
  // Someone who lives by spells keeps his distance while he can pay for one, and only waits when none is ready.
  const spells = Object.keys(p.skills).filter(id => SKILLS[id].type === 'magic' && SKILLS[id].target === 'foe' && guess(S, p, foe, id).damage > guess(S, p, foe).damage * 1.5);
  const caster = spells.some(id => p.sp >= SKILLS[id].sp(p.skills[id]));
  let best = null, value = caster ? 0 : Math.max(0, guess(S, p, foe).value * 1.2);
  for (const id of Object.keys(p.skills)) {
    const k = SKILLS[id];
    if (!HARM.has(k.type) || S.zones.some(z => z.skill === id && z.owner === p.id) || k.fx(p.skills[id]).coins || (k.target === 'self' && distance(p, foe) > k.area)) continue;
    const why = C.canUse(S, p, id, aimed(id, foe));
    if (why && !(caster && WALK.has(why))) continue;
    const it = guess(S, p, foe, id).value;
    if (it > value) { best = id; value = it; }
  }
  return best ? { do: 'skill', skill: best, target: aimed(best, foe) } : caster ? null : { do: 'attack', id: foe.id };
}

const content = S => { S.life.needs = { hunger: 80, energy: 80, hygiene: 80, bladder: 80, social: 80, fun: 80 }; };
function wait(S, time) { for (let i = 0; i < Math.round(time / DT); i++) { W.step(S); S.fx = []; } }

/* ---------------------------------------------------------------- Hunting alone */

/** Levels of what he hunts, counted from his own. */
const [LOW, HIGH] = mode === 'up' ? [8, 12] : [-4, 3];
function hunt(job, lv, jobLv, seed) {
  const S = hero(job, lv, jobLv, seed), p = S.player, prey = m => alive(m) && !MONSTERS[m.type].boss && m.lv >= lv + LOW && m.lv <= lv + HIGH;
  const count = m => m.spawns.reduce((sum, s) => sum + (prey({ hp: 1, type: s.monster, lv: MONSTERS[s.monster].lv }) ? s.n : 0), 0);
  const map = Object.values(MAPS).filter(m => m.spawns?.length && m.id !== 'mine').sort((a, b) => count(b) - count(a))[0];
  if (!count(map)) return null;
  const gate = map.portals[0], out = { job, map: map.id, falls: 0, rest: 0, exp: 0, used: {}, by: {} };
  const enter = () => { W.moveTo(S, map.id, gate.x, gate.y); Object.assign(p, W.nearestOpen(S, map.id, map.w / 2, map.h / 2)); };
  const caster = Object.keys(p.skills).some(id => SKILLS[id].type === 'magic' && SKILLS[id].fx(1).magic) && !['monk', 'crusader'].includes(job);
  enter();
  // He walks round a pack rather than into it, and leaves bosses for another day.
  const effort = m => distance(m, p) + 8 * S.mobs.filter(o => o !== m && MONSTERS[o.type].mood === 'feral' && distance(o, m) < 6).length + Math.max(0, m.lv - lv);
  for (let t = 0; t < seconds; t += BEAT) {
    if (p.map !== map.id) { enter(); Object.assign(p, { hp: C.derive(S, p).maxHp, sp: C.derive(S, p).maxSp }); }
    content(S);
    S.mobs = S.mobs.filter(m => !MONSTERS[m.type].boss);
    Object.assign(p, { lv, jobLv });
    const { maxHp, maxSp } = C.derive(S, p), sitting = p.act === 'sit', hunted = S.mobs.filter(m => alive(m) && m.target === 'player').sort((a, b) => distance(a, p) - distance(b, p));
    if (alive(p) && !hunted.length && (p.hp < maxHp * (sitting ? 0.95 : 0.7) || p.sp < maxSp * (caster ? (sitting ? 0.9 : 0.35) : sitting ? 0.6 : 0.15))) {
      out.rest += BEAT;
      if (!sitting) W.order(S, { do: 'sit' });
    } else if (alive(p) && !p.cast && S.clock >= p.busyUntil && p.order?.do !== 'skill') {
      const foe = S.mobs.find(m => m.id === p.target && alive(m)) ?? hunted[0] ?? S.mobs.filter(prey).map(m => [effort(m), m]).sort((a, b) => a[0] - b[0])[0]?.[1];
      if (foe) {
        const wish = choose(S, p, foe);
        if (wish?.do === 'skill') out.used[wish.skill] = (out.used[wish.skill] ?? 0) + 1;
        if (wish && (wish.do === 'skill' || p.order?.id !== foe.id)) W.order(S, wish);
      }
    }
    const up = alive(p);
    wait(S, BEAT);
    if (up && !alive(p)) { out.falls++; const by = S.mobs.find(m => m.id === p.killedBy)?.type; out.by[by] = (out.by[by] ?? 0) + 1; }
    out.exp += p.exp;
    p.exp = p.jobExp = 0;
  }
  out.kills = S.flags.kills ?? 0;
  return out;
}

const PHASES = [[1, 15, 15], [1, 32, 35], [2, 50, 10], [2, 72, 30], [2, 94, 50]];
const top = (all, n) => Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, k]) => `${id} ${k}`).join(', ');
function hunts() {
  for (const [tier, lv, jobLv] of PHASES) {
    const rows = Object.values(CLASSES).filter(c => c.tier === tier && (!only || only.includes(c.id))).map(c => {
      const runs = SEEDS.map(seed => hunt(c.id, lv, jobLv, seed)).filter(Boolean), mean = key => runs.reduce((sum, r) => sum + r[key], 0) / runs.length;
      const merge = key => runs.reduce((all, r) => { for (const id in r[key]) all[id] = (all[id] ?? 0) + r[key][id]; return all; }, {});
      return { id: c.id, map: runs[0]?.map ?? 'nowhere', kills: mean('kills') / seconds * 60, falls: mean('falls') / seconds * 240, rest: mean('rest') / seconds * 100, minutes: C.expFor(lv) / Math.max(1, mean('exp')) * seconds / 60, used: merge('used'), by: merge('by') };
    });
    if (!rows.length) continue;
    if (rows[0].map === 'nowhere') { console.log(`\nlevel ${lv}: nothing lives that far above him`); continue; }
    const middle = [...rows].sort((a, b) => a.kills - b.kills)[rows.length >> 1].kills;
    console.log(`\nlevel ${lv}, job level ${jobLv}: median ${middle.toFixed(1)} kills a minute`);
    for (const r of rows) {
      console.log(`${r.id.padEnd(11)} ${r.map.padEnd(9)} kills/min ${r.kills.toFixed(1).padStart(4)}  falls/4min ${r.falls.toFixed(1).padStart(4)}  resting ${String(Math.round(r.rest)).padStart(2)}%  min/level ${r.minutes.toFixed(1).padStart(5)}  | ${top(r.used, 4)}${Object.keys(r.by).length ? '  | felled by ' + top(r.by, 3) : ''}`);
    }
  }
}

/* ---------------------------------------------------------------- Bosses */

const TONICS = [[60, 'tonic-white'], [35, 'tonic-gold'], [1, 'tonic-amber']];
/** One boss, at its own level. Returns how it went. */
function boss(type, job, friends, seed) {
  const m = MONSTERS[type], lv = m.lv, tier2 = lv >= 45, S = hero(tier2 ? job : CLASSES[job].from, lv, tier2 ? Math.min(50, Math.max(5, lv - 42)) : Math.min(39, lv), seed), p = S.player;
  const map = Object.values(MAPS).find(x => x.spawns?.some(s => s.monster === type)), tonic = TONICS.find(([l]) => lv >= l)[1], bag = friends ? 40 : 0;
  for (const id of friends) {
    const who = S.people[id], own = CLASSES[who.job];
    raise(S, who, tier2 ? who.job : own.from ?? who.job, lv, tier2 ? Math.min(50, Math.max(5, lv - 42)) : Math.min(39, lv));
    S.party.push(id);
  }
  if (friends.length) S.bag[tonic] = bag;
  W.moveTo(S, map.id, map.portals[0].x, map.portals[0].y);
  const foe = S.mobs.find(x => x.type === type);
  S.mobs = [foe];
  S.respawns = [];
  Object.assign(p, W.nearestOpen(S, map.id, foe.x + 5, foe.y + 5));
  for (const id of friends) Object.assign(S.people[id], W.nearestOpen(S, map.id, p.x + 1, p.y + 1), { map: map.id, hidden: false });
  let downs = 0, t = 0;
  const up = new Set(friends);
  for (; t < 900 && alive(p) && alive(foe); t += BEAT) {
    content(S);
    p.lv = lv;
    const { maxHp } = C.derive(S, p);
    for (const id of friends) { if (alive(S.people[id])) up.add(id); else if (up.delete(id)) downs++; }
    if (p.hp < maxHp * 0.5 && t % 1 === 0) C.useItem(S, tonic); // one a second is as fast as anyone drinks
    if (!p.cast && S.clock >= p.busyUntil && p.order?.do !== 'skill') {
      const wish = choose(S, p, foe);
      if (wish && (wish.do === 'skill' || p.order?.id !== foe.id)) W.order(S, wish);
    }
    wait(S, BEAT);
  }
  return { won: !alive(foe), t, left: Math.round(foe.hp / m.hp * 100), downs, drunk: bag - (S.bag[tonic] ?? 0) };
}
function bossTable() {
  for (const m of Object.values(MONSTERS).filter(m => m.boss)) {
    console.log(`\n${m.name}, level ${m.lv}`);
    for (const job of only ?? ['knight', 'wizard', 'hunter', 'priest', 'assassin']) {
      const tell = friends => SEEDS.map(seed => { const r = boss(m.id, job, friends, seed); return r.won ? `won in ${(r.t / 60).toFixed(1)} min${friends.length ? `, ${r.drunk} tonics, ${r.downs} down` : ''}` : `lost after ${(r.t / 60).toFixed(1)} min, ${r.left}% left`; }).join(' | ');
      console.log(`${job.padEnd(10)} with friends: ${tell(FRIENDS)}\n${''.padEnd(10)} alone:        ${tell([])}`);
    }
  }
}
const FRIENDS = ['isolde', 'elsbeth'];

if (bosses) bossTable(); else hunts();
