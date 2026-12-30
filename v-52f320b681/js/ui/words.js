/**
 * Everything the screens put into words or pictures: labels, what a thing does, how gear compares, icons and portraits.
 * The rules never read this file.
 */
import { h, picture } from './dom.js';
import { MOODS, paintIcon, paintMonster, paintPortrait } from '../art.js';
import { minutes } from '../state.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { SKILLS } from '../data/skills.js';
import { STATUS, derive, equip } from '../rules/combat.js';

export const STATS = { str: ['STR', 'Strength', 'Harder blows, and more to carry'], agi: ['AGI', 'Agility', 'Faster attacks, easier dodging'], vit: ['VIT', 'Vitality', 'More health, tougher skin, stronger potions'],
  int: ['INT', 'Intellect', 'Stronger magic and more SP'], dex: ['DEX', 'Dexterity', 'Better aim, steadier damage, shorter casting'], luk: ['LUK', 'Luck', 'Critical hits, perfect dodges, and a little of everything'] };
export const SLOTS = { weapon: 'Weapon', shield: 'Shield', armour: 'Armour', cloak: 'Cloak', shoes: 'Shoes', head: 'Head', ring: 'Ring', charm: 'Charm' };
export const KINDS = { use: 'Potion or tool', food: 'Food', gift: 'Gift', loot: 'Loot', gear: 'Gear', card: 'Card', furniture: 'Furniture', seed: 'Seed', fish: 'Fish', material: 'Material', ammo: 'Ammunition' };
export const cap = s => s[0].toUpperCase() + s.slice(1);
/** What kind of thing it is, as exact as is useful in a list. */
export const kindOf = id => { const it = ITEMS[id]; return it.kind !== 'gear' ? KINDS[it.kind] : `${it.weapon ? cap(it.weapon) : SLOTS[it.slot]}${it.lv > 1 ? `, level ${it.lv}` : ''}`; };

/* ---------------------------------------------------------------- Numbers in words */

const PLAIN = { hp: 'max HP', sp: 'max SP', atk: 'attack', matk: 'magic attack', hit: 'hit', flee: 'flee', softDef: 'toughness', weight: 'carrying weight', hpRegen: 'HP every 6 seconds', spRegen: 'SP every 8 seconds', range: 'cells of range' };
const PERCENT = { hpPct: 'max HP', spPct: 'max SP', atkPct: 'attack', matkPct: 'magic attack', crit: 'critical chance', critDmg: 'critical damage', aspd: 'attack speed', speed: 'walking speed', dodge: 'perfect dodge', def: 'armour', mdef: 'magic armour', regenPct: 'HP recovery', spRegenPct: 'SP recovery', castPct: 'shorter casting', potion: 'from potions' };
const plus = v => (v > 0 ? `+${say2(v)}` : say2(v));
const say2 = v => String(Math.round(v * 10) / 10);

/** A bonus object as short lines. */
export function bonusLines(b = {}) {
  return Object.entries(b).flatMap(([k, v]) => {
    if (STATS[k]) return `${STATS[k][0]} ${plus(v)}`;
    if (PLAIN[k]) return `${plus(v)} ${PLAIN[k]}`;
    if (PERCENT[k]) return `${plus(v)}% ${PERCENT[k]}`;
    if (k === 'vsRace') return Object.entries(v).map(([r, n]) => `+${n}% damage to ${r}s`.replace('undeads', 'the undead').replace('fishs', 'fish'));
    if (k === 'vsElement') return Object.entries(v).map(([e, n]) => `+${n}% damage to ${e} foes`);
    if (k === 'vsSize') return Object.entries(v).map(([e, n]) => `+${n}% damage to ${e} foes`);
    if (k === 'resist') return Object.entries(v).map(([e, n]) => `${plus(n)}% ${e} resistance`);
    if (k === 'effectOnHit') return (Array.isArray(v) ? v : [v]).map(e => `${e.percent}% chance to leave a foe ${(STATUS[e.id]?.name ?? e.id).toLowerCase()}`);
    return [];
  });
}

export function effectName(id) { return STATUS[id]?.name ?? SKILLS[id]?.name ?? cap(id.replaceAll('-', ' ')); }
export const effectText = e => STATUS[e.id]?.text ?? SKILLS[e.id]?.text(Math.max(1, e.power | 0)) ?? '';

/** What a thing does, line by line, apart from its story. */
export function itemLines(id) {
  const it = ITEMS[id], out = [], u = it.use;
  if (u) {
    if (u.hp) out.push(`Restores ${u.hp} HP`);
    if (u.sp) out.push(`Restores ${u.sp} SP`);
    for (const [need, n] of Object.entries(u.need ?? {})) out.push(need === 'hunger' ? `Fills him up by ${n}` : `${plus(n)} ${need}`);
    if (u.cure) out.push(`Cures: ${u.cure.map(effectName).join(', ').toLowerCase()}`);
    if (u.buff) out.push(`${effectName(u.buff.id)} for ${span(u.buff.seconds)}`);
    if (u.warp) out.push('Takes you back to the town square');
  }
  if (it.kind === 'gear') {
    const bits = [];
    if (it.atk) bits.push(`Attack ${it.atk}`);
    if (it.matk) bits.push(`Magic ${it.matk}`);
    if (it.def) bits.push(`Armour ${it.def}`);
    if (it.mdef) bits.push(`Magic armour ${it.mdef}`);
    if (bits.length) out.push(bits.join(', '));
    out.push([it.weapon ? cap(it.weapon) : SLOTS[it.slot], it.weapon ? `weapon level ${it.weaponLv ?? 1}` : null, it.element && it.element !== 'neutral' ? it.element : null, it.lv > 1 ? `needs level ${it.lv}` : null].filter(Boolean).join(', '));
    if (it.jobs) out.push(`For: ${it.jobs.join(', ')}`);
  }
  if (it.kind === 'ammo') out.push(`Attack ${it.atk}, ${it.element}`);
  if (it.kind === 'card') out.push(`Fits: ${SLOTS[it.fits].toLowerCase()}`);
  if (it.kind === 'seed') out.push(`Grows into ${ITEMS[it.grows].name} in about ${it.hours} hours`);
  if (it.kind === 'furniture') out.push(`Comfort ${it.quality ?? 1}, takes ${it.w ?? 1} by ${it.h ?? 1} cells`);
  out.push(...bonusLines(it.bonus));
  return out;
}

export const span = s => (s >= 1e8 ? 'until switched off' : s >= 120 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.ceil(s))} s`);
/** World time left: a minute of the world is a second of play. */
export const left = s => (s >= 1440 ? `${Math.round(s / 1440)} d` : s >= 60 ? `${Math.floor(s / 60)} h` : `${Math.max(1, Math.ceil(s))} min`);
export const clockText = S => { const m = Math.floor(minutes(S) % 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const goodsName = (S, uid) => { const g = S.gear[uid]; return `${g.refine ? `+${g.refine} ` : ''}${ITEMS[g.item].name}`; };

/* ---------------------------------------------------------------- What the numbers would become */

const SHOWN = [['atk', 'Attack', d => (d.atk[0] + d.atk[1]) / 2 + d.flatAtk], ['matk', 'Magic attack', d => (d.matk[0] + d.matk[1]) / 2], ['maxHp', 'Max HP', d => d.maxHp], ['maxSp', 'Max SP', d => d.maxSp], ['def', 'Armour', d => d.def], ['softDef', 'Toughness', d => d.softDef],
  ['mdef', 'Magic armour', d => d.mdef], ['hit', 'Hit', d => d.hit], ['flee', 'Flee', d => d.flee], ['crit', 'Critical', d => d.crit], ['pace', 'Attacks a second', d => 1 / d.delay]];

/** The same world with one thing changed for one actor, on a copy: nothing real moves. */
function whatIf(S, actor, change) {
  const a = { ...actor, equip: { ...actor.equip }, stats: { ...actor.stats } }, world = { ...S, gear: { ...S.gear }, fx: [] };
  if (actor === S.player) world.player = a; else world.people = { ...S.people, [a.id]: a };
  const why = change(world, a);
  return why ? { why } : { d: derive(world, a) };
}
function changes(before, after) {
  return SHOWN.map(([id, name, read]) => ({ id, name, by: Math.round((read(after) - read(before)) * 100) / 100 })).filter(c => Math.abs(c.by) >= 0.01);
}
/** How wearing this piece would change things: { why } or { list }. `piece` is a gear uid, or an item id still in a shop. */
export function compare(S, actor, piece) {
  const made = whatIf(S, actor, (w, a) => {
    let uid = piece;
    if (!S.gear[piece]) { uid = 'gx'; w.gear.gx = { item: piece, refine: 0, cards: [] }; }
    return equip(w, a, uid);
  });
  return made.why ? made : { list: changes(derive(S, actor), made.d) };
}
export const comparison = result => (result.why ? h('p', { class: 'dim' }, result.why) : result.list.length
  ? h('ul', { class: 'changes' }, result.list.map(c => h('li', { key: c.id, class: c.by > 0 ? 'up' : 'down' }, `${c.name} ${c.by > 0 ? '+' : ''}${c.by}`)))
  : h('p', { class: 'dim' }, 'No change to your numbers.'));

/* ---------------------------------------------------------------- Pictures */

/** An icon is painted around (0, 0) on 32 units; a little air keeps its outline inside. */
export const icon = (look, size = 32) => picture(`i${look.shape}${look.colour}${look.colour2 ?? ''}`, size, canvas => {
  const c = canvas.getContext('2d'), k = canvas.width / 35;
  c.setTransform(k, 0, 0, k, canvas.width / 2, canvas.height / 2);
  paintIcon(c, look);
}, { class: 'icon' });
export const itemIcon = (id, size) => icon(ITEMS[id].look, size);
export const skillIcon = (id, size) => icon({ colour2: '#fff6dc', ...SKILLS[id].look }, size);

const lookKey = l => [l.skin, l.hair, l.hairStyle, l.eyes, l.outfit, l.colour, l.colour2, ...(l.extras ?? [])].join();
export function portrait(look, size, { mood = 'neutral', female = false, label = null } = {}) {
  const feeling = MOODS.includes(mood) ? mood : 'neutral';
  return picture(`p${lookKey(look)}${feeling}${female}`, size, c => paintPortrait(c, look, feeling, female), { class: 'portrait', ...(label && { role: 'img', 'aria-label': label, 'aria-hidden': null }) });
}
export function monster(m, size) {
  return picture(`m${m.id}`, size, canvas => {
    const c = canvas.getContext('2d'), k = canvas.width / 92;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, canvas.width / 2, canvas.height - 8 * k);
    paintMonster(c, m.look, { feral: m.mood === 'feral' });
    c.setTransform(1, 0, 0, 1, 0, 0);
  }, { class: 'portrait' });
}

/** Where a monster lives, for quests. */
export const homesOf = monsterId => Object.values(MAPS).filter(m => m.spawns.some(s => s.monster === monsterId)).map(m => m.name);
