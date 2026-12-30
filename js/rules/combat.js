/**
 * Fighting, classes and gear: every number between a click and a monster falling over.
 * Formulas follow Ragnarok Online before its renewal. What a skill does is data (SKILLS[id].fx); `apply` carries it out.
 * Actors may be passed as the object or as its id. Nothing here keeps state outside S except caches that can be thrown away.
 */
import { actorById, alive, between, chance, clamp, distance, emit, hostile, inParty, note, pick, rand } from '../state.js';
import { CLASSES } from '../data/classes.js';
import { ITEMS } from '../data/items.js';
import { MONSTERS } from '../data/monsters.js';
import { SKILLS } from '../data/skills.js';

/** What the rest of the game lends to the fight; the world replaces these, so no file has to import in a circle. */
export const hooks = {
  moodBonus: () => ({}),                    // (S) -> bonus from life.js
  isOpen: () => true,                       // (S, map, x, y) -> can one stand there; used by knockback and leaps
  sees: () => true,                         // (map, a, b) -> nothing in the way of a shot or a spell
  feed: () => {},                           // (S, need, n)
  warp: S => { S.flags.warp = true; return null; }, // (S) -> null or why not
  cheer: () => {},                          // (S, actorId, power 1-5) a serenade lifts someone's mood
  give: (S, item) => {                      // (S, itemId) one thing into the bag
    if (ITEMS[item].kind === 'gear') S.gear['g' + S.nextId++] = { item, refine: 0, cards: [] };
    else S.bag[item] = (S.bag[item] ?? 0) + 1;
    emit(S, { t: 'pickup', item, n: 1 });
  },
};

export const MAX_LEVEL = 99;
const STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
const FOREVER = 1e9;
const SLACK = 0.6; // the world stops walking this much outside the exact range

const who = (S, a) => (typeof a === 'string' ? actorById(S, a) : a) ?? null;
const isBoss = a => a.kind === 'mob' && !!MONSTERS[a.type].boss;

/* ================================================================ Tables */

export const ELEMENTS = ['neutral', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'shadow', 'ghost', 'undead'];

/** Percent of damage: ELEMENT_TABLE[level - 1][attack][defence], both in the order of ELEMENTS. Below zero it heals. */
export const ELEMENT_TABLE = [
  [[100, 100, 100, 100, 100, 100, 100, 100, 25, 100], [100, 25, 100, 150, 50, 100, 75, 100, 100, 100], [100, 100, 100, 50, 150, 100, 75, 100, 100, 100],
    [100, 50, 150, 25, 100, 100, 75, 100, 100, 125], [100, 175, 50, 100, 25, 100, 75, 100, 100, 100], [100, 100, 125, 125, 125, 0, 75, 50, 100, -25],
    [100, 100, 100, 100, 100, 100, 0, 125, 100, 150], [100, 100, 100, 100, 100, 50, 125, 0, 100, -25], [25, 100, 100, 100, 100, 100, 75, 75, 125, 100],
    [100, 100, 100, 100, 100, 50, 100, 0, 100, 0]],
  [[100, 100, 100, 100, 100, 100, 100, 100, 25, 100], [100, 0, 100, 175, 25, 100, 50, 75, 100, 100], [100, 100, 50, 25, 175, 100, 50, 75, 100, 100],
    [100, 25, 175, 0, 100, 100, 50, 75, 100, 150], [100, 175, 25, 100, 0, 100, 50, 75, 100, 100], [100, 75, 125, 125, 125, 0, 50, 25, 75, -50],
    [100, 100, 100, 100, 100, 100, -25, 150, 100, 175], [100, 100, 100, 100, 100, 25, 150, -25, 100, -50], [0, 75, 75, 75, 75, 75, 50, 50, 150, 125],
    [100, 75, 75, 75, 75, 25, 125, 0, 100, 0]],
  [[100, 100, 100, 100, 100, 100, 100, 100, 0, 100], [100, -25, 100, 200, 0, 100, 25, 50, 100, 125], [100, 100, 0, 0, 200, 100, 25, 50, 100, 75],
    [100, 0, 200, -25, 100, 100, 25, 50, 100, 175], [100, 200, 0, 100, -25, 100, 25, 50, 100, 100], [100, 50, 100, 100, 100, 0, 25, 0, 50, -75],
    [100, 100, 100, 100, 100, 125, -50, 175, 100, 200], [100, 100, 100, 100, 100, 0, 175, -50, 100, -75], [0, 50, 50, 50, 50, 50, 25, 25, 175, 150],
    [100, 50, 50, 50, 50, 0, 150, 0, 100, 0]],
  [[100, 100, 100, 100, 100, 100, 100, 100, 0, 100], [100, -50, 100, 200, 0, 75, 0, 25, 100, 150], [100, 100, -25, 0, 200, 75, 0, 25, 100, 50],
    [100, 0, 200, -50, 100, 75, 0, 25, 100, 200], [100, 200, 0, 100, -50, 75, 0, 25, 100, 100], [100, 25, 75, 75, 75, 0, 0, -25, 25, -100],
    [100, 75, 75, 75, 75, 125, -100, 200, 100, 200], [100, 75, 75, 75, 75, -25, 200, -100, 100, -100], [0, 25, 25, 25, 25, 25, 0, 0, 200, 175],
    [100, 25, 25, 25, 25, -25, 175, 0, 100, 0]],
];
export const elementPercent = (attack, defence, lv = 1) => ELEMENT_TABLE[lv - 1][ELEMENTS.indexOf(attack)][ELEMENTS.indexOf(defence)];

const SIZES = ['small', 'medium', 'large'];
/** Percent of the weapon's own attack that counts against small, medium and large. */
export const SIZE_TABLE = {
  fist: [100, 100, 100], dagger: [100, 75, 50], sword: [75, 100, 75], greatsword: [75, 75, 100], spear: [75, 75, 100], axe: [50, 75, 100],
  mace: [75, 100, 100], staff: [100, 100, 100], bow: [100, 100, 75], knuckle: [100, 75, 50], katar: [75, 100, 75], instrument: [75, 100, 75], book: [100, 100, 50],
};
const TWO_HANDED = ['greatsword', 'bow', 'katar'];
const REACH = { spear: 2.5, bow: 6 }; // for weapons whose item gives no range

/**
 * Effects that aren't skills. `bonus(power)` counts while it lasts, `blocks` stops everything, `hard` never works on a boss.
 * `text` is for the page. An effect with a skill's id takes its bonus from that skill, with power as the level.
 */
export const STATUS = {
  poison: { name: 'Poisoned', bad: true, bonus: () => ({ defPct: -25 }), text: 'Loses health every second, down to a quarter. Weaker defence.' },
  burn: { name: 'Burning', bad: true, text: 'Loses health every second.' },
  bleed: { name: 'Bleeding', bad: true, text: 'Loses health every second.' },
  freeze: { name: 'Frozen', bad: true, blocks: true, hard: true, bonus: () => ({ defPct: -50, mdef: 25 }), text: 'Can\'t act. Counts as water until something hits.' },
  stun: { name: 'Stunned', bad: true, blocks: true, hard: true, text: 'Can\'t act or dodge.' },
  sleep: { name: 'Asleep', bad: true, blocks: true, hard: true, text: 'Can\'t act until hurt.' },
  silence: { name: 'Silenced', bad: true, hard: true, text: 'Can\'t use skills.' },
  blind: { name: 'Blinded', bad: true, hard: true, bonus: () => ({ hitPct: -25, fleePct: -25 }), text: 'Hits and dodges a quarter less.' },
  curse: { name: 'Cursed', bad: true, hard: true, bonus: () => ({ atkPct: -25, speed: -40 }), text: 'No luck at all, weak blows, heavy feet.' },
  slow: { name: 'Slowed', bad: true, bonus: p => ({ speed: -p, aspd: -p / 2 }), text: 'Walks and strikes slower.' },
  root: { name: 'Held', bad: true, hard: true, text: 'Can\'t walk.' },
  provoke: { name: 'Enraged', bad: true, bonus: p => ({ atkPct: 2 + 3 * p, defPct: -5 - 5 * p }), text: 'Hits harder and forgets to guard.' },
  haste: { name: 'Haste', bonus: p => ({ aspd: p, speed: p }), text: 'Strikes and walks faster.' },
  might: { name: 'Might', bonus: p => ({ atkPct: p }), text: 'Hits harder.' },
  clarity: { name: 'Clarity', bonus: p => ({ matkPct: p, spRegen: p }), text: 'Stronger magic, and SP returns faster.' },
  stoneskin: { name: 'Stoneskin', bonus: p => ({ softDef: p }), text: 'Takes the edge off every blow.' },
  hide: { name: 'Hidden', text: 'Monsters can\'t see you.' },
  aegis: { name: 'Aegis', text: 'Absorbs damage.' },
  'call-spirits': { name: 'Spirit lights', text: 'Fuel for a monk\'s skills.' },
  'combo-1': { name: 'Opening', text: 'Chain Blows is ready.' },
  'combo-2': { name: 'Opening', text: 'Closing Blow is ready.' },
};
const BLOCKS = Object.keys(STATUS).filter(id => STATUS[id].blocks);
const isBad = id => !!(STATUS[id]?.bad || (!STATUS[id] && SKILLS[id] && (SKILLS[id].fx(1).debuff || SKILLS[id].fx(1).zone?.foes)));
/** The stat that shrugs each one off, percent for percent. */
const RESISTED_BY = { poison: 'vit', stun: 'vit', silence: 'vit', bleed: 'vit', burn: 'vit', blind: 'int', sleep: 'int', curse: 'luk', slow: 'agi', root: 'agi' };
const USUAL_SECONDS = { poison: 12, burn: 5, bleed: 8, freeze: 4, stun: 3, sleep: 8, silence: 8, blind: 10, curse: 10, slow: 5 };

/** Skills that are magic, which Silent Ground puts out. */
const MAGIC_JOBS = new Set(['mage', 'wizard', 'sage', 'acolyte', 'priest']);
const isMagic = k => MAGIC_JOBS.has(k.job) || !!k.fx(1).magic;

/* ================================================================ What an actor is worth right now */

const NESTED = new Set(['vsRace', 'vsElement', 'vsSize', 'resist', 'guardRace']);
function add(into, bonus) {
  for (const key in bonus) {
    const v = bonus[key];
    if (typeof v === 'number') into[key] = (into[key] ?? 0) + v;
    else if (NESTED.has(key)) {
      const sum = (into[key] ??= {});
      for (const k in v) sum[k] = (sum[k] ?? 0) + v[k];
    } else if (key === 'effectOnHit') (into[key] ??= []).push(v);
    else into[key] = v;
  }
}

/** The class and the ones it grew from, newest first. */
export function lineage(job) {
  const line = [];
  for (let id = job; id; id = CLASSES[id].from) line.push(id);
  return line;
}

const jobBonuses = {};
function jobBonus(job, jobLv) {
  return (jobBonuses[job + jobLv] ??= Object.fromEntries(Object.entries(CLASSES[job].jobBonus)
    .map(([stat, levels]) => [stat, levels.filter(l => l <= jobLv).length])));
}

/** A mood changes by the minute, so it is asked for once a second rather than for every blow. */
const moods = new WeakMap();
function moodOf(S) {
  const at = Math.floor(S.clock);
  let known = moods.get(S);
  if (known?.at !== at) moods.set(S, known = { at, bonus: hooks.moodBonus(S) ?? {} });
  return known.bonus;
}

const REFINE_ATK = [0, 2, 3, 5, 7]; // attack per refine, by weapon level
/** Before its renewal a weapon's weakest blow depended on DEX, its strongest on the weapon alone. */
function weaponRoll(item, dex, extra) {
  const max = (item.atk ?? 0) + extra;
  return [Math.min(max, Math.floor(dex * (0.8 + 0.2 * (item.weaponLv ?? 1)))), max];
}

export function hasEffect(actor, id) {
  return actor.effects.some(e => e.id === id);
}
export const blocked = actor => actor.effects.some(e => BLOCKS.includes(e.id));
/** Monsters must not look at, follow or hit someone unseen. */
export const unseen = actor => hasEffect(actor, 'hide');

/** The arrow on the string: the one chosen by using it, or else the first in the bag. `null` means he put them away. */
function arrows(S, a) {
  if (a !== S.player) return null;
  const chosen = S.flags.ammo;
  if (chosen === null) return null;
  if (S.bag[chosen] > 0) return ITEMS[chosen];
  for (const id in S.bag) if (ITEMS[id]?.kind === 'ammo') return ITEMS[id];
  return null;
}

/** Bag plus every piece of gear that nobody else is wearing. */
function load(S) {
  let sum = 0;
  for (const id in S.bag) sum += (ITEMS[id]?.weight ?? 0) * S.bag[id];
  const worn = new Set();
  for (const p of Object.values(S.people)) for (const slot in p.equip) worn.add(p.equip[slot]);
  for (const uid in S.gear) if (!worn.has(uid)) sum += ITEMS[S.gear[uid].item]?.weight ?? 0;
  return Math.round(sum * 10) / 10;
}

export function derive(S, actor) {
  const a = who(S, actor), mob = a.kind === 'mob' ? MONSTERS[a.type] : null, b = {};
  const equip = a.equip ?? {}, piece = slot => (equip[slot] ? ITEMS[S.gear[equip[slot]]?.item] : undefined);
  const held = mob ? null : piece('weapon'), other = mob ? null : piece('shield');
  const weapon = mob ? null : held?.weapon ?? 'fist', shield = other?.slot === 'shield';
  let def = mob ? mob.def : 0, mdef = mob ? mob.mdef : 0, armourEl = mob ? mob.element : 'neutral', refineAtk = 0, itemMatk = 0;

  if (!mob) {
    add(b, jobBonus(a.job, a.jobLv));
    for (const slot in equip) {
      const gear = S.gear[equip[slot]], it = ITEMS[gear?.item];
      if (!it) continue;
      if (it.bonus) add(b, it.bonus);
      for (const card of gear.cards) if (ITEMS[card]?.bonus) add(b, ITEMS[card].bonus);
      if (it.slot === 'weapon') {
        if (slot === 'weapon') refineAtk = gear.refine * REFINE_ATK[it.weaponLv ?? 1];
        itemMatk += it.matk ?? 0;
        continue;
      }
      def += (it.def ?? 0) + (it.def ? Math.floor(gear.refine * 0.66) : 0);
      mdef += it.mdef ?? 0;
      itemMatk += it.matk ?? 0;
      if (it.atk) add(b, { atk: it.atk });
      if (slot === 'armour' && it.element) armourEl = it.element;
    }
    for (const id in a.skills) {
      const k = SKILLS[id];
      if (k?.type !== 'passive' || !a.skills[id]) continue;
      const f = k.fx(a.skills[id]);
      if ((f.when && !f.when.includes(weapon)) || (f.shield && !shield) || f.below) continue;
      add(b, f.bonus);
    }
    if (a === S.player) add(b, moodOf(S));
  }
  let rooted = false, hidden = false;
  for (const e of a.effects) {
    const s = STATUS[e.id];
    if (s) { if (s.bonus) add(b, s.bonus(e.power)); if (e.id === 'root') rooted = true; continue; }
    const f = SKILLS[e.id]?.fx(e.power);
    if (f?.bonus) add(b, f.bonus);
    if (f?.rooted) hidden = true;
  }
  const n = key => b[key] ?? 0;
  const cursed = hasEffect(a, 'curse'), frozen = hasEffect(a, 'freeze'), helpless = blocked(a);
  const stats = {};
  for (const s of STATS) stats[s] = Math.max(0, (a.stats[s] ?? 0) + n(s));
  if (cursed) stats.luk = 0;
  const { str, agi, vit, int, dex, luk } = stats;

  let maxHp, maxSp;
  if (mob) { maxHp = mob.hp; maxSp = 0; } else {
    const c = CLASSES[a.job];
    maxHp = Math.floor((35 + c.hp[0] * a.lv + c.hp[1] * (a.lv * (a.lv + 1) / 2 - 1)) * (1 + vit / 100));
    maxSp = Math.floor((c.sp[0] + c.sp[1] * a.lv) * (1 + int / 100));
  }
  maxHp = Math.max(1, Math.floor((maxHp + n('hp')) * (1 + n('hpPct') / 100)));
  maxSp = Math.max(0, Math.floor((maxSp + n('sp')) * (1 + n('spPct') / 100)));
  // Skills that only help the badly hurt need to know max HP first.
  if (!mob) for (const id in a.skills) {
    const f = SKILLS[id]?.type === 'passive' && a.skills[id] ? SKILLS[id].fx(a.skills[id]) : null;
    if (f?.below && a.hp < maxHp * f.below / 100) add(b, f.bonus);
  }

  // Attack: a part from the body, a part from the weapon, and a flat part that defence can't touch.
  const ammo = weapon === 'bow' ? arrows(S, a) : null, far = weapon === 'bow' || weapon === 'instrument';
  const [main, off] = far ? [dex, str] : [str, dex], pct = 1 + n('atkPct') / 100;
  const statusAtk = mob ? 0 : (main + Math.floor(main / 10) ** 2 + Math.floor(off / 5) + Math.floor(luk / 5)) * pct;
  const roll = (mob ? mob.atk : held ? weaponRoll(held, dex, ammo?.atk ?? 0) : [0, 0]).map(v => v * pct);
  if (b.maxRoll) roll[0] = roll[1];
  const magic = 1 + n('matkPct') / 100;
  const matk = mob ? (Array.isArray(mob.matk) ? mob.matk : [mob.matk * 0.85, mob.matk]) : [int + Math.floor(int / 7) ** 2 + itemMatk, int + Math.floor(int / 5) ** 2 + itemMatk];

  const base = mob ? mob.attackDelay : (CLASSES[a.job].delay[weapon] ?? 1.5) * (1 - agi / 250 - dex / 1000);
  const defScale = 1 + n('defPct') / 100;
  let speed = (mob ? mob.speed : 4.5) * Math.max(0.1, 1 + n('speed') / 100);
  if (hidden) speed *= n('creep') / 100;
  if (a.cast) speed *= n('freeCast') / 100;
  if (rooted || helpless) speed = 0;

  return {
    maxHp, maxSp, stats, shield,
    atk: [Math.floor(statusAtk + roll[0]), Math.floor(statusAtk + roll[1])], statusAtk, weaponAtk: roll, flatAtk: n('atk') + refineAtk,
    matk: [Math.floor(matk[0] * magic), Math.floor(matk[1] * magic)],
    hit: Math.floor((a.lv + dex + n('hit')) * (1 + n('hitPct') / 100)),
    flee: helpless ? 0 : Math.floor((a.lv + agi + n('flee')) * (1 + n('fleePct') / 100)),
    dodge: helpless ? 0 : 1 + luk / 10 + n('dodge'),
    crit: (1 + luk * 0.3 + n('crit')) * (weapon === 'katar' ? 2 : 1),
    def: clamp((def + n('def')) * defScale, 0, 90), softDef: Math.floor(((mob ? vit : Math.floor(vit * 0.8)) + n('softDef')) * Math.max(0, defScale)),
    mdef: clamp(mdef + n('mdef'), 0, 90), softMdef: int + Math.floor(vit / 2),
    delay: Math.max(0.2, base * Math.max(0.1, 1 - n('aspd') / 100)),
    range: mob ? mob.range : (held?.range ?? REACH[weapon] ?? 1.5) + (weapon === 'bow' ? n('range') : 0),
    speed, element: b.weaponEl ?? (ammo && ammo.element !== 'neutral' ? ammo.element : held?.element) ?? 'neutral',
    armour: frozen ? { element: 'water', lv: 1 } : { element: b.armourEl ?? armourEl, lv: mob?.elementLv ?? 1 },
    size: mob?.size ?? 'medium', race: mob?.race ?? 'human', bonus: b, weapon, ammo: ammo?.id ?? null,
    weight: a === S.player ? load(S) : 0, maxWeight: 2000 + 30 * str + n('weight'),
  };
}

/* ================================================================ Being hurt, being healed */

export function removeEffect(actor, id) {
  const i = actor.effects.findIndex(e => e.id === id);
  if (i < 0) return false;
  actor.effects.splice(i, 1);
  return true;
}

/** Out of the shadows: whatever was hiding this actor ends. */
export function reveal(S, a) {
  if (!unseen(a)) return;
  a.effects = a.effects.filter(e => e.id !== 'hide' && !(SKILLS[e.id]?.fx(1).unseen));
}

/** A monster that is attacked or provoked fights back, and so does its kin close by if the kind sticks together. */
function provoked(S, mob, by) {
  if (mob.kind !== 'mob' || !by || !hostile(S, by, mob) || !alive(mob)) return;
  const first = !mob.angry;
  mob.angry = true;
  if (!alive(who(S, mob.target))) mob.target = by.id;
  if (!first || !MONSTERS[mob.type].social) return;
  for (const kin of S.mobs) if (kin !== mob && kin.type === mob.type && alive(kin) && distance(kin, mob) <= 7) {
    kin.angry = true;
    kin.target ??= by.id;
  }
}

function breakCast(S, a) {
  if (alive(a)) a.sp += Math.ceil(a.cast?.paid?.sp ?? 0); // a spell that never happened costs nothing
  a.cast = null;
  if (a.act === 'cast') a.act = 'idle';
  emit(S, { t: 'cast', who: a.id, skill: null, seconds: 0, broken: true });
}

function die(S, a, by) {
  Object.assign(a, { hp: 0, act: 'dead', effects: [], cast: null, path: [], target: null });
  if (by) a.killedBy = by.id;
  emit(S, { t: 'die', at: a.id });
}

/**
 * Takes health away. Returns how much was really taken.
 * o: el, crit, hits (for show), tick (poison and the like: breaks neither spells nor ice), shared (already passed on once).
 */
export function hurt(S, toRef, amount, fromRef = null, o = {}) {
  const to = who(S, toRef), from = who(S, fromRef);
  if (!alive(to) || !(amount > 0)) return 0;
  if (from ? !hostile(S, from, to) : to.kind === 'person' && !inParty(S, to)) return 0;
  let n = Math.max(1, Math.round(amount));

  const oath = !o.shared && to.effects.find(e => e.id === 'sworn-shield'), keeper = oath && who(S, oath.from);
  if (keeper && keeper !== to && alive(keeper) && inParty(S, keeper) && keeper.map === to.map && distance(keeper, to) <= 12) {
    return hurt(S, keeper, n, from, { ...o, shared: true });
  }
  const aegis = to.effects.find(e => e.id === 'aegis');
  if (aegis) {
    aegis.power -= n;
    if (aegis.power <= 0) removeEffect(to, 'aegis');
    n = Math.max(0, -aegis.power);
  }
  const took = Math.min(to.hp, n);
  to.hp -= took;
  emit(S, { t: 'hit', at: to.id, n, crit: !!o.crit, miss: false, el: o.el ?? 'neutral', from: from?.id ?? null, hits: o.hits ?? 1 });
  provoked(S, to, from);
  if (to.hp <= 0) { die(S, to, from); return took; }
  removeEffect(to, 'sleep');
  if (to.act === 'sit' || to.act === 'sleep') to.act = 'idle';
  if (!o.tick) {
    removeEffect(to, 'freeze');
    reveal(S, to);
    // After the first third of a spell the words carry themselves.
    if (to.cast && n > 0 && S.clock < to.cast.start + (to.cast.end - to.cast.start) / 3 && !isBoss(to) && !derive(S, to).bonus.steady) breakCast(S, to);
  }
  return took;
}

/** Gives health and SP back, never above the maximum. `quiet` is for what the body does by itself. */
export function restore(S, toRef, hp = 0, sp = 0, quiet = false) {
  const to = who(S, toRef);
  if (!alive(to)) return 0;
  const { maxHp, maxSp } = derive(S, to);
  const h = clamp(Math.round(hp), 0, Math.max(0, maxHp - to.hp)), s = clamp(Math.round(sp), 0, Math.max(0, maxSp - to.sp));
  to.hp += h;
  to.sp += s;
  if (!quiet && (h || s)) emit(S, { t: 'heal', at: to.id, n: h, sp: s });
  return h + s;
}

/** Puts an effect on someone, no questions of luck asked. False if it can't take hold. */
export function addEffect(S, toRef, id, seconds, power = 1, fromRef = null) {
  const to = who(S, toRef), from = who(S, fromRef);
  if (!alive(to) || !(seconds > 0)) return false;
  if (isBad(id)) {
    if (from ? !hostile(S, from, to) : to.kind === 'person' && !inParty(S, to)) return false;
    provoked(S, to, from);
    if (isBoss(to) && STATUS[id]?.hard) return false;
  } else if (from && hostile(S, from, to)) return false;
  const group = SKILLS[id]?.group;
  if (group) to.effects = to.effects.filter(e => e.id === id || SKILLS[e.id]?.group !== group);
  const old = to.effects.find(e => e.id === id), until = S.clock + seconds;
  if (old) {
    if (power < old.power && !['aegis', 'call-spirits'].includes(id)) return true; // a weaker one can't replace it
    Object.assign(old, { until: power === old.power ? Math.max(old.until, until) : until, power, from: from?.id ?? null });
    return true;
  }
  to.effects.push({ id, until, power, from: from?.id ?? null });
  if (BLOCKS.includes(id)) {
    to.path = [];
    if (to.cast) breakCast(S, to);
  }
  if (id === 'silence' && to.cast) breakCast(S, to);
  emit(S, { t: 'effect', at: to.id, id });
  return true;
}

/** Tries to put a bad effect on a foe; stats and gear help against anything that isn't certain. */
function inflict(S, from, to, { id, percent, seconds, power }) {
  if (!alive(to) || !hostile(S, from, to)) return false;
  if (percent < 100) {
    const d = derive(S, to), stat = id === 'freeze' ? d.mdef : d.stats[RESISTED_BY[id]] ?? 0;
    percent *= clamp(1 - stat / 100, 0, 1) * clamp(1 - (d.bonus.resist?.[id] ?? 0) / 100, 0, 1);
    if (!chance(S, percent)) return false;
  }
  const usual = id === 'burn' || id === 'bleed' ? 2 + Math.ceil(from.lv / 2) : id === 'slow' ? 40 : 1;
  return addEffect(S, to, id, seconds ?? USUAL_SECONDS[id] ?? 8, power ?? usual, from);
}

/* ================================================================ Blows and spells */

/** Is someone inside ground that keeps this kind of harm out? */
function warded(S, a, kind) {
  for (const z of S.zones) {
    const guard = SKILLS[z.skill].fx(z.lv).zone.guard;
    if (guard !== kind || z.map !== a.map || distance(z, a) > z.area) continue;
    const owner = who(S, z.owner);
    if (kind !== 'magic' && (!owner || hostile(S, owner, a) || (owner.kind === 'mob') !== (a.kind === 'mob'))) continue;
    if (z.hits != null && --z.hits <= 0) z.until = S.clock;
    return true;
  }
  return false;
}

function missed(S, from, to, el, more) {
  emit(S, { t: 'hit', at: to.id, n: 0, crit: false, miss: true, el, from: from.id, ...more });
  provoked(S, to, from);
  return 0;
}

/** More than two attackers wear a dodger out: a tenth of flee for each one beyond the second. */
function crowd(S, a) {
  const foes = a.kind === 'mob' ? [S.player, ...S.party.map(id => S.people[id])] : S.mobs;
  let n = 0;
  for (const f of foes) if (f && f.target === a.id && alive(f) && distance(f, a) <= 3) n++;
  return clamp(1 - 0.1 * (n - 2), 0, 1);
}

/** Percent chance for a plain blow to land, before critical hits and perfect dodges. */
export function hitChance(S, from, to, acc = 0) {
  const d = derive(S, to);
  const raw = 80 + derive(S, from).hit - Math.floor(d.flee * crowd(S, who(S, to)));
  return clamp(raw * (1 + acc / 100), 5, 95);
}

/** What the target's own armour, luck and curses make of the damage. Same for steel, spells and flasks. */
function soften(S, from, to, a, d, el, damage) {
  damage *= elementPercent(el, d.armour.element, d.armour.lv) / 100;
  damage *= 1 - clamp(d.bonus.resist?.[el] ?? 0, -100, 95) / 100;
  damage *= 1 - clamp(d.bonus.guardRace?.[a.race] ?? 0, 0, 95) / 100;
  damage *= 1 - clamp(d.bonus.cut ?? 0, 0, 95) / 100;
  damage *= 1 + (d.bonus.hurtMore ?? 0) / 100;
  // Monsters more than three levels above their prey hit harder and harder.
  if (from.kind === 'mob') damage *= 1 + 0.05 * clamp(from.lv - to.lv - 3, 0, 20);
  if (damage > 0 && removeEffect(to, 'sentence')) damage *= 2;
  return damage;
}

/** Hands the damage over; an element the target feeds on heals it instead. */
function land(S, from, to, damage, el, o) {
  if (damage < 0) { restore(S, to, -damage); provoked(S, to, from); return 0; }
  if (damage < 0.5) return missed(S, from, to, el);
  return hurt(S, to, damage, from, { el, crit: o.crit, hits: o.hits });
}

/**
 * One weapon hit. o: pct, n (equal hits), el, acc, sure (no missing), noDef, crit (always), flat, far (a shot),
 * basic (may be a critical, may be dodged by luck), hand ([min, max] of another weapon).
 */
function strike(S, from, to, o = {}) {
  if (!alive(from) || !alive(to) || !hostile(S, from, to)) return 0;
  const a = derive(S, from), d = derive(S, to), el = o.el ?? a.element;
  if (warded(S, to, o.far ? 'ranged' : 'melee')) return missed(S, from, to, el);
  if (!o.far && !blocked(to) && d.bonus.counter && !o.answer) {
    to.effects = to.effects.filter(e => !SKILLS[e.id]?.fx(1).bonus?.counter);
    missed(S, from, to, el, { blocked: true });
    if (distance(from, to) <= d.range + SLACK) strike(S, to, from, { crit: true, answer: true });
    return 0;
  }
  const crit = o.crit || (o.basic && !!a.weapon && chance(S, a.crit - d.stats.luk * 0.2));
  if (!crit && !o.sure) {
    if (o.basic && chance(S, d.dodge)) return missed(S, from, to, el);
    if (!blocked(to) && !chance(S, hitChance(S, from, to, o.acc))) return missed(S, from, to, el);
  }
  if (d.bonus.block && !blocked(to) && chance(S, d.bonus.block)) return missed(S, from, to, el, { blocked: true });

  const [low, high] = o.hand ?? a.weaponAtk, size = a.weapon && !a.bonus.noSize ? SIZE_TABLE[a.weapon][SIZES.indexOf(d.size)] / 100 : 1;
  let damage = a.statusAtk + (crit ? high : low + rand(S) * (high - low)) * size;
  damage *= (o.pct ?? 100) / 100;
  if (crit) damage *= 1.4 * (1 + (a.bonus.critDmg ?? 0) / 100);
  else if (!o.noDef) {
    const vit = d.stats.vit, luckyGuard = Math.max(0, Math.floor(vit * vit / 150 - vit * 0.3));
    damage = damage * (1 - d.def / 100) - d.softDef - rand(S) * luckyGuard;
  }
  damage = Math.max(1, damage + a.flatAtk + (o.flat ?? 0));
  const v = a.bonus, vs = (key, what) => 1 + (v[key]?.[what] ?? 0) / 100;
  damage *= vs('vsRace', d.race) * vs('vsElement', d.armour.element) * vs('vsSize', d.size);
  if (o.far) damage *= 1 - clamp(d.bonus.rangedCut ?? 0, 0, 95) / 100;
  const hits = o.n ?? 1, dealt = land(S, from, to, soften(S, from, to, a, d, el, damage) * hits, el, { crit, hits: o.show ?? hits });

  if (dealt > 0) {
    if (!o.far && d.bonus.reflect) hurt(S, from, dealt * d.bonus.reflect / 100, to, { el: 'neutral' });
    for (const e of a.bonus.effectOnHit ?? []) inflict(S, from, to, e);
  }
  return dealt;
}

/** One spell. Magic never misses. */
function spell(S, from, to, { pct = 100, n = 1, el = 'neutral' }) {
  if (!alive(from) || !alive(to) || !hostile(S, from, to)) return 0;
  if (warded(S, to, 'magic') || warded(S, from, 'magic')) return missed(S, from, to, el);
  const a = derive(S, from), d = derive(S, to), [low, high] = a.matk;
  const damage = Math.max(1, (low + rand(S) * (high - low)) * pct / 100 * (1 - d.mdef / 100) - d.softMdef);
  return land(S, from, to, soften(S, from, to, a, d, el, damage) * n, el, { hits: n });
}

/** base + so much per stat, for healing and for harm that no armour stops. */
function amount(S, from, { base = 0, per = {}, boost }, to) {
  const d = derive(S, from);
  let sum = base;
  for (const key in per) sum += per[key] * (key === 'lv' ? from.lv : key === 'foeVit' ? derive(S, to).stats.vit : d.stats[key]);
  if (boost === 'falcon') return sum + (d.bonus.falcon ?? 0);
  return sum * (1 + (d.bonus[boost] ?? 0) / 100);
}

/** Everything one use of `f` (a skill's fx, or its zone) does to one target. */
function apply(S, k, f, lv, from, to, paid = {}) {
  const bad = !!(f.hit || f.magic || f.misc || f.inflict || f.debuff || f.zone?.foes || f.foes);
  if (bad) {
    if (!alive(to) || !hostile(S, from, to)) return;
    if (f.vs) { const d = derive(S, to); if (!f.vs.includes(d.race) && !(f.vs.includes('undead') && d.armour.element === 'undead')) return; }
    let harmful = false, landed = false;
    if (f.hit) {
      const h = f.hit, n = h.bySize ? SIZES.indexOf(derive(S, to).size) + 1 : h.perSphere ? paid.spheres : h.n;
      const pct = (h.max ? between(S, h.pct, h.max) : h.pct) + (h.perSp ?? 0) * (paid.sp ?? 0);
      harmful = true;
      landed = strike(S, from, to, { ...h, n, pct, el: h.el ?? k.element ?? undefined, far: h.thrown || rangeOf(S, from, k.id) > 3 }) > 0;
    }
    if (f.magic) { harmful = true; landed = spell(S, from, to, { ...f.magic, el: f.magic.el ?? k.element ?? 'neutral' }) > 0 || landed; }
    if (f.misc && alive(to)) {
      const el = f.misc.el ?? k.element ?? 'neutral', n = f.misc.n ?? 1;
      harmful = true;
      landed = land(S, from, to, soften(S, from, to, derive(S, from), derive(S, to), el, amount(S, from, f.misc, to)) * n, el, { hits: n }) > 0 || landed;
    }
    if (!alive(to) || (harmful && !landed)) return;
    for (const i of f.inflict ?? []) inflict(S, from, to, i);
    if (f.debuff && chance(S, f.debuff.percent)) addEffect(S, to, k.id, f.debuff.seconds, lv, from);
    if (f.debuff) provoked(S, to, from);
    if (f.foes) addEffect(S, to, k.id, f.buff, lv, from);
    if (f.push) push(S, paid.centre ?? from, to, f.push);
    return;
  }
  if (f.revive && !alive(to)) {
    to.hp = Math.max(1, Math.round(derive(S, to).maxHp * f.revive / 100));
    to.act = 'idle';
    emit(S, { t: 'heal', at: to.id, n: to.hp, sp: 0 });
    return;
  }
  if (!alive(to)) return;
  if (f.cure) to.effects = to.effects.filter(e => !f.cure.includes(e.id));
  if (f.heal || f.healPct) restore(S, to, (f.heal ? amount(S, from, f.heal) : 0) + derive(S, to).maxHp * (f.healPct ?? 0) / 100);
  if (f.sp) restore(S, to, 0, amount(S, from, f.sp));
  if (f.cheer) hooks.cheer(S, to.id, f.cheer);
  if (f.gather) {
    addEffect(S, to, k.id, f.buff, f.gather, from);
  } else if (f.buff) {
    const seconds = f.buff * (k.group === 'song' ? 1 + (derive(S, from).bonus.songPct ?? 0) / 100 : 1);
    addEffect(S, to, k.id, seconds, f.aegis ? Math.round(derive(S, to).maxHp * f.aegis / 100) : lv, from);
    if (f.unseen) {
      addEffect(S, to, 'hide', seconds, 1, from);
      for (const m of S.mobs) if (m.target === to.id) m.target = null;
    }
  }
}

const lights = a => a.effects.find(e => e.id === 'call-spirits')?.power ?? 0;

/** One basic attack. The world decides when, and keeps the beat with derive().delay. Returns null, or why not. */
export function attack(S, fromRef, toRef) {
  const from = who(S, fromRef), to = who(S, toRef);
  const why = cannotAct(S, from) ?? cannotReach(S, from, to, derive(S, from).range);
  if (why) return why;
  reveal(S, from);
  const a = derive(S, from), b = a.bonus, far = from.kind === 'mob' ? a.range > 3 : a.weapon === 'bow';
  face(from, to.x, to.y);
  if (a.ammo && !(b.saveAmmo && chance(S, b.saveAmmo))) {
    take(S, a.ammo);
    if (!S.bag[a.ammo]) note(S, `That was the last ${ITEMS[a.ammo].name}.`, 'bad');
  }
  let dealt;
  if (b.triple && chance(S, b.triple.percent)) {
    dealt = strike(S, from, to, { pct: b.triple.pct, far, show: 3 });
    addEffect(S, from, 'combo-1', 2, 1, from);
  } else dealt = strike(S, from, to, { basic: true, far, n: b.double && chance(S, b.double) ? 2 : 1 });
  const second = b.offhand && from.equip.shield && ITEMS[S.gear[from.equip.shield].item];
  if (second?.slot === 'weapon') {
    const pct = 1 + (b.atkPct ?? 0) / 100;
    dealt += strike(S, from, to, { pct: b.offhand, hand: weaponRoll(second, a.stats.dex, 0).map(v => v * pct) });
  }
  if (!(dealt > 0) || from.kind === 'mob') return null;
  if (b.snatch && chance(S, b.snatch)) rob(S, from, to);
  if (!alive(to)) return null;
  if (b.autocast && chance(S, b.autocast.percent)) {
    const id = pick(S, b.autocast.skills);
    emit(S, { t: 'skill', skill: id, from: from.id, at: to.id, x: to.x, y: to.y });
    apply(S, SKILLS[id], SKILLS[id].fx(b.autocast.lv), b.autocast.lv, from, to);
  }
  const dive = from.skills?.['talon-dive'];
  if (dive && a.weapon === 'bow' && hasEffect(from, 'falconry') && chance(S, 1 + a.stats.luk / 3)) perform(S, from, 'talon-dive', dive, to, to.x, to.y);
  return null;
}

/* ================================================================ Using skills */

export function levelOf(actor, id) {
  return (actor.kind === 'mob' ? MONSTERS[actor.type].skills?.find(s => s.id === id)?.lv : actor.skills?.[id]) ?? 0;
}
/** Cells a skill reaches for this actor. */
export const rangeOf = (S, actor, id) => SKILLS[id].range ?? derive(S, actor).range;

function cannotAct(S, a) {
  if (!alive(a)) return 'Not while down';
  if (blocked(a)) return 'You can\'t move';
  if (a.cast) return 'Already casting';
  if (a === S.player) { const { weight, maxWeight } = derive(S, a); if (weight > maxWeight * 0.9) return 'Too much to carry'; }
  return null;
}
function cannotReach(S, a, to, range) {
  if (!alive(to)) return 'No target';
  if (!hostile(S, a, to)) return 'That is not an enemy';
  if (to.map !== a.map) return 'No target';
  if (unseen(to)) return 'Can\'t see it';
  if (distance(a, to) > range + SLACK) return 'Too far away';
  return range > 3 && !hooks.sees(a.map, a, to) ? 'Something is in the way' : null;
}

const party = S => [S.player, ...S.party.map(id => S.people[id])];
const near = (list, at, r) => list.filter(b => b && b.map === at.map && !b.hidden && distance(b, at) <= r);
function foesNear(S, a, at, r) {
  const foes = a.kind === 'mob' ? party(S) : inParty(S, a) ? S.mobs : [];
  return near(foes, { map: a.map, x: at.x, y: at.y }, r).filter(alive);
}
function friendsNear(S, a, at, r) {
  const own = a.kind === 'mob' ? S.mobs.filter(m => m.type === a.type) : inParty(S, a) ? party(S) : [a];
  return near(own, { map: a.map, x: at.x, y: at.y }, r).filter(alive);
}

/** A target as given by the world, turned into { to } and a spot. A monster's healing goes to itself unless told otherwise. */
function aim(S, a, k, target) {
  let to = typeof target === 'string' ? who(S, target) : null;
  if (k.target === 'self') to = a;
  if (k.target === 'friend' && (!to || hostile(S, a, to))) to = to && a.kind !== 'mob' ? to : a;
  const at = to ?? (target && typeof target === 'object' ? target : null);
  return { to, x: at?.x, y: at?.y };
}

export function canUse(S, actor, id, target = null) {
  const a = who(S, actor), k = SKILLS[id], lv = k ? levelOf(a, id) : 0;
  if (!lv) return 'Not learned yet';
  if (k.type === 'passive') return 'Always active';
  const f = k.fx(lv), stop = cannotAct(S, a), mob = a.kind === 'mob', helper = a.kind === 'person';
  if (stop) return stop;
  if (hasEffect(a, 'silence')) return 'Silenced';
  if ((k.type === 'toggle' || f.toggle) && hasEffect(a, id)) return null; // switching off is always allowed
  if (S.clock < a.busyUntil || S.clock < (a.cooldowns.any ?? 0) || S.clock < (a.cooldowns[id] ?? 0)) return 'Not ready yet';

  const d = derive(S, a), { to, x, y } = aim(S, a, k, target);
  if (!mob) {
    if (k.weapons && !k.weapons.includes(d.weapon)) return `Needs ${k.weapons.length > 1 ? 'one of these: ' : 'this weapon: '}${k.weapons.join(', ')}`;
    if (f.shield && !d.shield) return 'Needs a shield';
    if (f.with && !hasEffect(a, f.with)) return `Needs ${SKILLS[f.with].name}`;
    if (f.combo && !hasEffect(a, f.combo)) return 'Not the moment for that';
    if (f.hidden && !unseen(a)) return 'Only while hidden';
    if (f.falcon && !hasEffect(a, 'falconry')) return 'Your falcon isn\'t here';
    if (lights(a) < (f.spheres ?? (f.spheresUpTo || f.act === 'absorb' ? 1 : 0))) return 'Not enough spirit lights';
    if (a === S.player && f.coins > S.coins) return 'Not enough coins';
    if (f.hpCost && a.hp <= d.maxHp * f.hpCost / 100) return 'Too weak for that';
    if (a.sp < k.sp(lv)) return 'Not enough SP';
  }
  if (isMagic(k) && inSilence(S, a)) return 'No magic works here';
  const reach = k.range ?? d.range;
  if (k.target === 'foe') {
    const why = cannotReach(S, a, to, reach);
    if (why) return why;
    const e = derive(S, to);
    if (f.undead && e.race !== 'undead' && e.armour.element !== 'undead') return 'Only works on the undead';
    if (f.poisoned && !hasEffect(to, 'poison')) return 'It isn\'t poisoned';
    if (f.behind && !unseen(a) && !blocked(to) && to.target === a.id) return 'It is watching you';
    if (f.act === 'steal' && to.robbed) return 'Its pockets are empty';
    if (f.act === 'mug' && to.mugged) return 'No coins left on it';
    if (f.act === 'dispel' && to.effects.every(z => isBad(z.id))) return 'Nothing to dispel';
  } else if (k.target === 'friend') {
    if (to.map !== a.map || to.hidden) return 'No target';
    if ((to.kind === 'mob') !== mob) return 'That is not a friend';
    if (f.revive ? alive(to) : !alive(to)) return f.revive ? 'They are not down' : 'Not while they are down';
    if (f.others && to === a) return 'Someone else, not yourself';
    if (distance(a, to) > reach + SLACK) return 'Too far away';
    if (f.cure && !to.effects.some(e => f.cure.includes(e.id))) return 'Nothing to cure';
    if (mob && f.healPct && to.hp >= derive(S, to).maxHp) return 'Not hurt';
  } else if (k.target === 'ground') {
    if (x === undefined || y === undefined) return 'Choose a place';
    if (distance(a, { x, y }) > reach + SLACK) return 'Too far away';
    if (!hooks.sees(a.map, a, { x, y })) return 'Something is in the way';
    if (isMagic(k) && inSilence(S, { map: a.map, x, y })) return 'No magic works here';
    if (helper && kindly(f) && !friendsNear(S, a, { x, y }, k.area).length) return 'Nobody there needs it';
  }
  // A companion doesn't sing over her own song, or repaint a blade that already burns.
  if (helper && k.group && (k.target === 'friend' ? to : a).effects.some(e => SKILLS[e.id]?.group === k.group)) return 'Another one is still going';
  return null;
}
const inSilence = (S, at) => S.zones.some(z => SKILLS[z.skill].fx(z.lv).zone.guard === 'magic' && z.map === at.map && distance(z, at) <= z.area);
/** Ground that shelters friends rather than harming foes. */
const kindly = f => !!f.zone && (!!f.zone.guard || !!f.zone.heal || (!!f.bonus && !f.zone.foes));

/** Seconds a cast takes for this actor: DEX 150 does away with it. */
export function castTime(S, actor, id, lv = levelOf(who(S, actor), id)) {
  const d = derive(S, actor);
  const seconds = SKILLS[id].cast(lv) * clamp(1 - d.stats.dex / 150, 0, 1) * clamp(1 - (d.bonus.castPct ?? 0) / 100, 0, 1);
  return seconds < 0.05 ? 0 : seconds;
}

/** Pays, then acts at once or begins casting. Returns null, or why not (and then nothing is paid). */
export function startSkill(S, actor, id, target = null) {
  const a = who(S, actor), why = canUse(S, a, id, target);
  if (why) return why;
  const k = SKILLS[id], lv = levelOf(a, id), f = k.fx(lv);
  if ((k.type === 'toggle' || f.toggle) && hasEffect(a, id)) {
    if (f.unseen) reveal(S, a); else removeEffect(a, id);
    if (f.zone) S.zones = S.zones.filter(z => z.skill !== id || z.owner !== a.id);
    return null;
  }
  const { to, x, y } = aim(S, a, k, target);
  if (a.act === 'sit' || a.act === 'sleep') a.act = 'idle';
  if (to !== a) face(a, x, y);

  const paid = {};
  if (a.kind !== 'mob') {
    paid.sp = f.spendAll ? a.sp : k.sp(lv);
    a.sp = Math.max(0, a.sp - Math.ceil(paid.sp));
    if (f.coins && a === S.player) S.coins -= f.coins;
    if (f.hpCost) a.hp = Math.max(1, a.hp - Math.round(derive(S, a).maxHp * f.hpCost / 100));
    paid.spheres = f.spheres ?? Math.min(f.spheresUpTo ?? 0, lights(a));
    spendLights(a, paid.spheres);
  }
  const seconds = castTime(S, a, id, lv);
  if (!seconds) { finish(S, a, id, lv, to, x, y, paid); return null; }
  a.cast = { skill: id, lv, target: to?.id ?? null, x, y, start: S.clock, end: S.clock + seconds, paid };
  a.act = 'cast';
  if (!derive(S, a).bonus.freeCast) a.path = [];
  emit(S, { t: 'cast', who: a.id, skill: id, seconds });
  return null;
}
function spendLights(a, n) {
  const e = n && a.effects.find(z => z.id === 'call-spirits');
  if (!e) return;
  e.power -= n;
  if (e.power <= 0) removeEffect(a, 'call-spirits');
}

/** The moment a skill goes off, and the pause it asks for afterwards. */
function finish(S, a, id, lv, to, x, y, paid) {
  const k = SKILLS[id], d = derive(S, a);
  a.act = 'hit';
  a.hitAt = S.clock;
  perform(S, a, id, lv, to, x, y, paid);
  // Blows come no faster than the weapon swings; every skill leaves a short breath.
  const pause = Math.max(k.delay(lv) * (1 - clamp(d.bonus.delayPct ?? 0, 0, 90) / 100), k.type === 'attack' ? d.delay : 0.3);
  a.cooldowns.any = S.clock + pause;
  if (k.cooldown(lv)) a.cooldowns[id] = S.clock + k.cooldown(lv);
  a.busyUntil = Math.max(a.busyUntil, S.clock + Math.min(pause, 0.3));
  if (k.type === 'attack') a.nextHit = Math.max(a.nextHit, S.clock + Math.min(pause, d.delay));
}

/** What a skill does, with nothing left to check or pay. */
function perform(S, a, id, lv, to, x, y, paid = {}) {
  const k = SKILLS[id], f = k.fx(lv);
  emit(S, { t: 'skill', skill: id, from: a.id, at: to?.id ?? null, x: x ?? a.x, y: y ?? a.y });
  if (f.act && f.act !== 'vanish') ACTS[f.act](S, a, to, f, { x, y });
  if (!f.stays && !f.unseen && f.hidden === undefined) reveal(S, a);
  if (f.zone) {
    layZone(S, a, k, lv, f, { x: x ?? a.x, y: y ?? a.y });
    if (f.toggle) addEffect(S, a, id, f.buff, lv, a);
  } else {
    const ground = { x, y }, harm = f.hit || f.magic || f.misc || f.inflict || f.debuff;
    const list = f.party ? friendsNear(S, a, a, k.area)
      : k.target === 'self' ? (harm ? foesNear(S, a, a, k.area) : f.act && !f.buff ? [] : [a])
        : k.target === 'ground' ? (harm ? foesNear(S, a, ground, k.area) : [])
          : k.target === 'foe' && k.area ? [...new Set([to, ...foesNear(S, a, to, k.area)])] : [to];
    // A blast throws things away from its middle, a blow away from whoever struck it.
    const centre = k.target === 'ground' ? ground : null;
    for (const b of list) apply(S, k, f, lv, a, b, { ...paid, centre });
  }
  if (f.act === 'vanish') ACTS.vanish(S, a); // last, or the smoke itself would give him away
  if (f.hidden && !f.stays) reveal(S, a);
  if (f.poisoned && alive(to)) removeEffect(to, 'poison');
  if (f.combo) removeEffect(a, f.combo);
  if (f.opens) addEffect(S, a, f.opens, 2, 1, a);
  if (f.with) removeEffect(a, f.with);
}

/** The odd ones out. */
const ACTS = {
  steal(S, a, to, f) {
    if (chance(S, f.percent + derive(S, a).stats.dex / 10)) rob(S, a, to);
  },
  mug(S, a, to, f) {
    if (!chance(S, f.percent)) return;
    const coins = f.coins2 + 2 * to.lv;
    to.mugged = true;
    S.coins += coins;
    note(S, `+${coins} coins`, 'good');
  },
  breakSpell(S, a, to, f) {
    if (!to.cast || isBoss(to)) return;
    breakCast(S, to);
    restore(S, a, 0, f.back);
  },
  dispel(S, a, to, f) {
    provoked(S, to, a);
    if (chance(S, f.percent)) to.effects = to.effects.filter(e => isBad(e.id));
  },
  banish(S, a, to, f) {
    if (!isBoss(to) && chance(S, f.percent)) hurt(S, to, to.hp, a, { el: 'holy' });
  },
  charge(S, a, to) {
    slide(S, a, to.x - a.x, to.y - a.y, Math.max(0, distance(a, to) - 1));
  },
  behind(S, a, to) {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][to.dir ?? 0]; // dir 0 looks south, so its back is north
    const spot = [[dx, dy], [dy, dx], [-dy, -dx], [-dx, -dy]].map(([i, j]) => ({ x: to.x + i, y: to.y + j })).find(p => hooks.isOpen(S, a.map, p.x, p.y));
    if (spot) Object.assign(a, spot, { path: [] });
    face(a, to.x, to.y);
  },
  blink(S, a, to, f, at) {
    slide(S, a, at.x - a.x, at.y - a.y, distance(a, at));
  },
  backslide(S, a, to, f) {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][a.dir ?? 0];
    slide(S, a, dx, dy, f.cells);
  },
  vanish(S, a) {
    for (const m of S.mobs) if (m.target === a.id && distance(m, a) <= 8 && !isBoss(m)) { m.target = null; m.angry = false; }
  },
  absorb(S, a, to, f) {
    const n = lights(a);
    spendLights(a, n);
    restore(S, a, 0, f.each * n);
  },
  warp(S) {
    const why = hooks.warp(S);
    if (why) note(S, why, 'bad');
  },
};

/** One thing the monster carries, once. It doesn't notice. */
function rob(S, a, to) {
  if (to.kind !== 'mob' || to.robbed) return false;
  const pockets = MONSTERS[to.type].drops.filter(d => ITEMS[d.item] && ITEMS[d.item].kind !== 'card');
  let left = rand(S) * pockets.reduce((sum, d) => sum + d.percent, 0);
  const got = pockets.find(d => (left -= d.percent) < 0);
  if (!got) return false;
  to.robbed = true;
  hooks.give(S, got.item);
  return true;
}

function face(a, x, y) {
  const dx = x - a.x, dy = y - a.y;
  if (Math.abs(dx) + Math.abs(dy) < 0.01) return;
  a.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : (dy < 0 ? 2 : 0);
}
/** Moves someone in a straight line until the way or the distance ends. */
function slide(S, a, dx, dy, far) {
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return;
  a.path = [];
  for (let left = far; left > 0; left -= 0.25) {
    const step = Math.min(left, 0.25), x = a.x + (dx / length) * step, y = a.y + (dy / length) * step;
    if (!hooks.isOpen(S, a.map, x, y)) return;
    a.x = x;
    a.y = y;
  }
}
function push(S, from, to, n) {
  if (isBoss(to) || derive(S, to).bonus.steady) return;
  const still = distance(from, to) < 0.05;
  slide(S, to, still ? 0 : to.x - from.x, still ? 1 : to.y - from.y, n);
}

/* ================================================================ Things on the ground */

/** Zone: { id, skill, lv, owner, map, x, y, area, start, until, next, hits }. What it does is SKILLS[skill].fx(lv).zone. */
function layZone(S, a, k, lv, f, at) {
  const z = f.zone, mine = S.zones.filter(o => o.owner === a.id && (o.skill === k.id || (k.group && SKILLS[o.skill].group === k.group)));
  const extra = z.limit ? mine.slice(0, Math.max(0, mine.length - z.limit + 1)) : [];
  S.zones = S.zones.filter(o => !extra.includes(o));
  if (z.guard === 'magic') S.zones = S.zones.filter(o => o.map !== a.map || distance(o, at) > k.area || !isMagic(SKILLS[o.skill]));
  S.zones.push({
    id: 'z' + S.nextId++, skill: k.id, lv, owner: a.id, map: a.map, x: at.x, y: at.y, area: k.area,
    start: S.clock, until: S.clock + z.seconds, next: S.clock, hits: z.hits ?? null,
  });
}

export function stepZones(S, dt) {
  const gone = new Set();
  for (const z of [...S.zones]) {
    if (!S.zones.includes(z)) continue;
    const owner = who(S, z.owner), k = SKILLS[z.skill], f = k.fx(z.lv).zone;
    if (f.follow) {
      if (!alive(owner) || !hasEffect(owner, z.skill)) { gone.add(z); continue; }
      const side = { x: owner.x + 0.9, y: owner.y - 0.4 }, far = distance(z, side);
      if (z.map !== owner.map || far > 12) Object.assign(z, side, { map: owner.map });
      else if (far > 0.05) { const go = Math.min(1, dt * 7 / far); z.x += (side.x - z.x) * go; z.y += (side.y - z.y) * go; }
      continue;
    }
    if (S.clock + 1e-6 >= z.until || !alive(owner) || z.map !== S.player.map) { gone.add(z); continue; }
    if (f.trap) {
      if (foesNear(S, owner, z, 0.9).length) { gone.add(z); burst(S, z, owner, k, f, z, z.area); }
      continue;
    }
    if (!f.every || S.clock + 1e-6 < z.next) continue;
    z.next = Math.max(z.next + f.every, S.clock); // stays on its own beat, whatever the step is
    if (f.wall) { for (const b of foesNear(S, owner, z, z.area)) slide(S, b, b.x - z.x, b.y - z.y || 0.02, z.area + 0.1 - distance(z, b)); continue; } // not even a boss gets through
    if (f.buff) {
      const list = f.foes ? foesNear(S, owner, z, z.area) : friendsNear(S, owner, z, z.area);
      for (const b of list) addEffect(S, b, z.skill, f.buff, z.lv, owner);
      continue;
    }
    if (f.heal) for (const b of friendsNear(S, owner, z, z.area)) restore(S, b, amount(S, owner, f.heal));
    let at = z, r = z.area;
    if (f.rain) {
      const turn = rand(S) * Math.PI * 2, away = Math.sqrt(rand(S)) * z.area;
      at = { x: z.x + Math.cos(turn) * away, y: z.y + Math.sin(turn) * away };
      r = f.rain;
      emit(S, { t: 'skill', skill: z.skill, from: z.owner, at: null, ...at });
    }
    if ((f.hit || f.magic || f.misc || f.inflict) && burst(S, z, owner, k, f, at, r) && z.hits != null && --z.hits <= 0) gone.add(z);
  }
  if (gone.size) S.zones = S.zones.filter(z => !gone.has(z));
}
/** Hits the foes in reach once. Returns whether there were any. */
function burst(S, z, owner, k, f, at, r) {
  let list = foesNear(S, owner, at, r);
  if (f.single) list = list.sort((a, b) => distance(a, at) - distance(b, at)).slice(0, 1);
  const { heal, ...harm } = f;
  for (const b of list) apply(S, k, harm, z.lv, owner, b, { centre: at });
  if (f.trap) emit(S, { t: 'skill', skill: z.skill, from: z.owner, at: null, x: z.x, y: z.y });
  return list.length > 0;
}

/* ================================================================ Every step */

/** True on the one step in every `period` seconds that crosses the mark, so nothing has to be counted in S. */
const ticks = (S, dt, period) => Math.floor((S.clock + 1e-6) / period) !== Math.floor((S.clock - dt + 1e-6) / period);

export function stepCombat(S, actor, dt) {
  const a = who(S, actor);
  if (!alive(a)) return;
  if (a.effects.length) {
    if (a.effects.some(e => e.until <= S.clock)) a.effects = a.effects.filter(e => e.until > S.clock);
    if (ticks(S, dt, 1)) suffer(S, a);
    if (!alive(a)) return;
    for (const e of [...a.effects]) {
      const f = STATUS[e.id] ? null : SKILLS[e.id]?.fx(e.power);
      if (f?.drain && ticks(S, dt, 1 / f.drain) && (a.sp -= 1) <= 0) {
        a.sp = 0;
        if (f.unseen) reveal(S, a); else removeEffect(a, e.id);
      }
      // The falcon lives on the ground list, which is swept when the map changes.
      if (f?.toggle && f.zone && !S.zones.some(z => z.skill === e.id && z.owner === a.id)) layZone(S, a, SKILLS[e.id], e.power, f, a);
    }
  }
  if (a.cast && S.clock + 1e-6 >= a.cast.end) {
    const { skill, lv, target, x, y, paid } = a.cast, k = SKILLS[skill], to = target && who(S, target);
    a.cast = null;
    a.act = 'idle';
    // The target may have died, fled or hidden meanwhile; then the spell is lost.
    const f = k.fx(lv), lost = target && (!to || to.map !== a.map || (f.revive ? alive(to) : !alive(to))
      || (k.target === 'foe' && (!hostile(S, a, to) || unseen(to) || distance(a, to) > rangeOf(S, a, skill) + 4)));
    if (lost) {
      if (a.kind !== 'mob') a.sp += Math.ceil(paid.sp ?? 0);
      emit(S, { t: 'cast', who: a.id, skill: null, seconds: 0, broken: true });
    }
    else finish(S, a, skill, lv, to || null, to ? to.x : x, to ? to.y : y, paid);
  }
  if (a.kind !== 'mob') recover(S, a, dt);
}

/** Poison, fire and open wounds, once a second. */
function suffer(S, a) {
  for (const e of [...a.effects]) {
    if (!alive(a)) return;
    const from = who(S, e.from), by = from && hostile(S, from, a) ? from : null;
    if (e.id === 'poison') {
      const { maxHp } = derive(S, a);
      // Capped by level, or a drop of venom would be the best weapon against a giant.
      if (a.hp > maxHp / 4) hurt(S, a, Math.min(1 + maxHp * 0.01, 10 + 3 * a.lv), by, { el: 'poison', tick: true });
    } else if (e.id === 'burn') hurt(S, a, e.power, by, { el: 'fire', tick: true });
    else if (e.id === 'bleed') hurt(S, a, e.power, by, { el: 'neutral', tick: true });
  }
}

/** On one's feet HP returns every 6 seconds and SP every 8, a little. Sitting down brings all of it back in about 20 seconds. */
function recover(S, a, dt) {
  const rest = a.act === 'sit' || a.act === 'sleep', forHp = ticks(S, dt, rest ? 2 : 6), forSp = ticks(S, dt, rest ? 2 : 8);
  if (!forHp && !forSp) return;
  const d = derive(S, a), b = d.bonus;
  if (a.hp > d.maxHp) a.hp = d.maxHp;
  if (a.sp > d.maxSp) a.sp = d.maxSp;
  if (d.weight > d.maxWeight * 0.5 || ['poison', 'burn', 'bleed'].some(id => hasEffect(a, id))) return;
  const hp = (2 + Math.floor(d.maxHp / 50) + Math.floor(d.stats.vit / 5) + (b.hpRegen ?? 0)) * (1 + (b.regenPct ?? 0) / 100);
  const sp = (2 + Math.floor(d.maxSp / 60) + Math.floor(d.stats.int / 6) + (b.spRegen ?? 0)) * (1 + (b.spRegenPct ?? 0) / 100);
  restore(S, a, forHp ? hp + (rest ? d.maxHp * 0.06 : 0) : 0, forSp ? sp + (rest ? d.maxSp * 0.06 : 0) : 0, true);
}

/* ================================================================ Growing */

/** What one monster of a level is worth, the yardstick for both curves. Follows the exp column in monsters.js. */
const WORTH = [[1, 3], [5, 16], [10, 65], [20, 230], [30, 560], [40, 1100], [50, 1900], [60, 3400], [70, 6000], [80, 10500], [90, 18000], [99, 28000]];
const JOB_SHARE = 0.65;
function worth(lv) {
  const i = clamp(WORTH.findIndex(([l]) => l >= lv), 1, WORTH.length - 1), [l0, e0] = WORTH[i - 1], [l1, e1] = WORTH[i];
  return e0 + (e1 - e0) * (clamp(lv, 1, 99) - l0) / (l1 - l0);
}
/** Kills of your own level that one more level takes. */
export const killsFor = lv => 1 + 0.66 * lv + Math.max(0, lv - 60) ** 2 * 0.014;
/** Exp needed to leave this level. */
export const expFor = lv => Math.round(worth(lv) * killsFor(lv));
/** Same for job levels, using the base level one is likely to have by then. */
export function jobExpFor(tier, jobLv) {
  const [lv, kills] = tier === 0 ? [jobLv, 2 + 0.7 * jobLv] : tier === 1 ? [10 + jobLv, 9 + 0.68 * jobLv] : [52 + 0.8 * jobLv, 25 + 1.3 * jobLv];
  return Math.round(worth(lv) * JOB_SHARE * kills);
}

/** Stat points for reaching the next level from this one, and all a character of a level has ever had. */
export const statPointsFor = lv => Math.floor(lv / 5) + 3;
export function statPointsAt(lv) {
  let n = 48;
  for (let l = 1; l < lv; l++) n += statPointsFor(l);
  return n;
}

export function gainExp(S, actor, exp, jobExp = 0) {
  const a = who(S, actor), c = CLASSES[a.job], before = a.lv;
  a.exp += Math.max(0, exp);
  while (a.lv < MAX_LEVEL && a.exp >= expFor(a.lv)) {
    a.exp -= expFor(a.lv);
    a.statPoints += statPointsFor(a.lv);
    a.lv++;
  }
  if (a.lv >= MAX_LEVEL) a.exp = 0;
  if (a.lv > before) {
    emit(S, { t: 'level', who: a.id });
    if (alive(a)) { const d = derive(S, a); a.hp = d.maxHp; a.sp = d.maxSp; }
  }
  const jobBefore = a.jobLv;
  a.jobExp += Math.max(0, jobExp);
  while (a.jobLv < c.maxJob && a.jobExp >= jobExpFor(c.tier, a.jobLv)) {
    a.jobExp -= jobExpFor(c.tier, a.jobLv);
    a.jobLv++;
    a.skillPoints++;
  }
  if (a.jobLv >= c.maxJob) a.jobExp = 0;
  if (a.jobLv > jobBefore) emit(S, { t: 'job', who: a.id });
}

export const statCost = value => Math.floor((value - 1) / 10) + 2;
export function raiseStat(S, actor, stat) {
  const a = who(S, actor);
  if (!STATS.includes(stat)) return 'No such stat';
  if (a.stats[stat] >= 99) return 'Already at its best';
  if (a.statPoints < statCost(a.stats[stat])) return 'Not enough stat points';
  a.statPoints -= statCost(a.stats[stat]);
  a.stats[stat]++;
  return null;
}

/** null if a point can go into this skill now, else why not. */
export function canLearn(actor, id) {
  const k = SKILLS[id], have = actor.skills[id] ?? 0;
  if (!k || !lineage(actor.job).includes(k.job)) return 'Not for your class';
  if (have >= k.max) return 'Already mastered';
  for (const [need, lv] of Object.entries(k.needs)) if ((actor.skills[need] ?? 0) < lv) return `Needs ${SKILLS[need].name} ${lv}`;
  return actor.skillPoints < 1 ? 'No skill points' : null;
}
export function learnSkill(S, actor, id) {
  const a = who(S, actor), why = canLearn(a, id);
  if (why) return why;
  a.skillPoints--;
  a.skills[id] = (a.skills[id] ?? 0) + 1;
  return null;
}

const CHANGE_AT = [10, 40]; // job level that opens the next class, by tier
export function nextClasses(actor) {
  const { tier } = CLASSES[actor.job];
  return actor.jobLv >= CHANGE_AT[tier] ? Object.keys(CLASSES).filter(id => CLASSES[id].from === actor.job) : [];
}
export function changeClass(S, actor, id) {
  const a = who(S, actor), now = CLASSES[a.job];
  if (CLASSES[id]?.from !== a.job) return 'That path isn\'t open to you';
  if (a.jobLv < CHANGE_AT[now.tier]) return `Needs job level ${CHANGE_AT[now.tier]}`;
  Object.assign(a, { job: id, jobLv: 1, jobExp: 0 });
  if (a === S.player && a.look) Object.assign(a.look, CLASSES[id].look);
  for (const slot in a.equip) if (cannotWear(a, ITEMS[S.gear[a.equip[slot]].item])) delete a.equip[slot];
  fit(S, a);
  emit(S, { t: 'job', who: a.id });
  return null;
}

/** Spends all points the way the class plans it: stats kept in proportion, skills one after the other. */
export function autoBuild(S, actor) {
  const a = who(S, actor), plan = lineage(a.job).map(id => CLASSES[id].plan), share = plan[0].stats;
  for (;;) {
    const open = Object.keys(share).filter(s => a.stats[s] < 99).sort((x, y) => a.stats[x] / share[x] - a.stats[y] / share[y]);
    if (!open.length || raiseStat(S, a, open[0])) break;
  }
  const wanted = [...plan.flatMap(p => p.skills), ...Object.keys(SKILLS).filter(id => lineage(a.job).includes(SKILLS[id].job))];
  const learn = id => { // one level of this, or of whatever it still needs
    for (const [need, lv] of Object.entries(SKILLS[id].needs)) if ((a.skills[need] ?? 0) < lv) return learn(need);
    return learnSkill(S, a, id) === null;
  };
  for (const id of wanted) while (a.skillPoints > 0 && (a.skills[id] ?? 0) < SKILLS[id].max && learn(id));
}

/* ================================================================ Items and gear */

function take(S, item) {
  if (!(S.bag[item] > 0)) return false;
  if (!--S.bag[item]) delete S.bag[item];
  return true;
}

/** The player uses one thing from his bag. Returns null, or why not. */
export function useItem(S, id) {
  const p = S.player, it = ITEMS[id];
  if (!alive(p)) return 'Not while down';
  if (!(S.bag[id] > 0)) return 'You have none';
  if (it.kind === 'ammo') { S.flags.ammo = S.flags.ammo === id ? null : id; return null; }
  if (!it.use) return 'You can\'t use that';
  if (blocked(p)) return 'You can\'t move';
  const { hp, sp, cure, buff, warp, need } = it.use;
  if (warp) {
    const why = hooks.warp(S);
    if (why) return why;
  }
  take(S, id);
  const d = derive(S, p), more = 1 + (d.bonus.potion ?? 0) / 100;
  if (hp || sp) restore(S, p, (hp ?? 0) * (1 + d.stats.vit * 0.02) * more, (sp ?? 0) * (1 + d.stats.int * 0.02) * more);
  if (cure) p.effects = p.effects.filter(e => !cure.includes(e.id));
  if (buff) addEffect(S, p, buff.id, buff.seconds, buff.power, p);
  for (const key in need) hooks.feed(S, key, need[key]);
  return null;
}

function cannotWear(a, it) {
  if (it?.kind !== 'gear') return 'You can\'t wear that';
  if (it.jobs && !lineage(a.job).some(j => it.jobs.includes(j))) return 'Not for your class';
  if (it.weapon && !CLASSES[a.job].weapons.includes(it.weapon)) return 'Your class can\'t use that weapon';
  return null;
}
const oneBlade = it => it?.weapon === 'dagger' || it?.weapon === 'sword';

/** Puts a piece on, taking off whatever is in the way. An assassin's second blade goes in the other hand. */
export function equip(S, actor, uid) {
  const a = who(S, actor), it = ITEMS[S.gear[uid]?.item], why = cannotWear(a, it);
  if (why) return why;
  if (a.lv < (it.lv ?? 1)) return `Needs level ${it.lv}`;
  if ([S.player, ...Object.values(S.people)].some(p => p !== a && Object.values(p.equip ?? {}).includes(uid))) return 'Someone else is wearing it';
  if (Object.values(a.equip).includes(uid)) return 'Already on';
  const inHand = slot => ITEMS[S.gear[a.equip[slot]]?.item];
  const second = it.slot === 'weapon' && a.skills['dual-blades'] && oneBlade(it) && oneBlade(inHand('weapon')) && !inHand('shield');
  if (it.slot === 'shield' && TWO_HANDED.includes(inHand('weapon')?.weapon)) delete a.equip.weapon;
  if (it.slot === 'weapon' && !second && (TWO_HANDED.includes(it.weapon) || (inHand('shield')?.slot === 'weapon' && !oneBlade(it)))) delete a.equip.shield;
  a.equip[second ? 'shield' : it.slot] = uid;
  fit(S, a);
  return null;
}
export function unequip(S, actor, slot) {
  const a = who(S, actor);
  if (!a.equip[slot]) return 'Nothing there';
  delete a.equip[slot];
  fit(S, a);
  return null;
}
/** Health and SP never stay above what the new gear allows. */
function fit(S, a) {
  // A guard needs its shield, and a sword trick its sword.
  for (const { id } of [...a.effects]) {
    const k = SKILLS[id], d = derive(S, a);
    if (k?.target === 'self' && !k.fx(1).party && ((k.fx(1).shield && !d.shield) || (k.weapons && !k.weapons.includes(d.weapon)))) removeEffect(a, id);
  }
  const { maxHp, maxSp } = derive(S, a);
  a.hp = Math.min(a.hp, maxHp);
  a.sp = Math.min(a.sp, maxSp);
}

/** By weapon level (0 is armour): the last safe refine, then the chance for each one after it. */
const REFINE = [
  { safe: 4, odds: [60, 40, 40, 20, 20, 10], ore: 'ore-fine', coins: 1000 },
  { safe: 7, odds: [60, 40, 20], ore: 'ore-rough', coins: 50 },
  { safe: 6, odds: [60, 40, 20, 20], ore: 'ore-rough', coins: 200 },
  { safe: 5, odds: [60, 50, 20, 20, 20], ore: 'ore-fine', coins: 1000 },
  { safe: 4, odds: [60, 40, 40, 20, 20, 10], ore: 'ore-fine', coins: 3000 },
];
export const MAX_REFINE = 10;
function refineRules(S, uid) {
  const it = ITEMS[S.gear[uid]?.item];
  if (!it || !(it.slot === 'weapon' || it.def)) return null; // rings and charms have nothing to hammer
  return REFINE[it.slot === 'weapon' ? it.weaponLv ?? 1 : 0];
}
/** { ore, coins, safe } for the next step, or null if it can't be refined. */
export const refineCost = (S, uid) => refineRules(S, uid);
/** Percent for the next step; 100 up to the safe limit. */
export function refineChance(S, uid) {
  const rules = refineRules(S, uid), now = S.gear[uid]?.refine;
  if (!rules || now >= MAX_REFINE) return 0;
  return now < rules.safe ? 100 : clamp(rules.odds[now - rules.safe] + (derive(S, S.player).bonus.refine ?? 0), 0, 100);
}
export function refine(S, uid) {
  const rules = refineRules(S, uid), gear = S.gear[uid];
  if (!rules) return 'That can\'t be refined';
  if (gear.refine >= MAX_REFINE) return 'It can\'t get any better';
  if (S.coins < rules.coins) return `Needs ${rules.coins} coins`;
  if (!(S.bag[rules.ore] > 0)) return `Needs ${ITEMS[rules.ore]?.name ?? rules.ore}`;
  S.coins -= rules.coins;
  take(S, rules.ore);
  if (chance(S, refineChance(S, uid))) {
    gear.refine++;
    return 'done';
  }
  for (const p of [S.player, ...Object.values(S.people)]) for (const slot in p.equip) if (p.equip[slot] === uid) { delete p.equip[slot]; fit(S, p); }
  delete S.gear[uid];
  return 'broken';
}

/** Sets a card from the bag into a free slot, for good. */
export function setCard(S, uid, cardId) {
  const gear = S.gear[uid], it = ITEMS[gear?.item], card = ITEMS[cardId];
  if (!it || card?.kind !== 'card') return 'That is not a card';
  if (card.fits !== it.slot) return `This card goes into: ${card.fits}`;
  if (gear.cards.length >= (it.slots ?? 0)) return 'No free slot';
  if (!take(S, cardId)) return 'You have none';
  gear.cards.push(cardId);
  return null;
}
