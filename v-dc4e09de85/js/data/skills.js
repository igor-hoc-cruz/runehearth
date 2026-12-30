/**
 * Every skill in the game, as data. `fx(level)` says what a skill does and js/rules/combat.js carries it out.
 * `text(level)` is written from that same fx, so a number on the screen can't differ from the number in a fight.
 *
 * What fx may hold (times in seconds, percents as whole numbers):
 *   bonus            stat changes, same keys as an item's; a passive has them always, a buff while it lasts
 *   when / shield / below   a passive only counts with these weapons / with a shield / under this percent of HP
 *   hit magic misc   physical, magical, and plain damage that ignores defence; `n` hits of the same size
 *   heal sp revive cure buff party debuff inflict push    what it gives to friends or does to foes
 *   zone             something left on the ground: { seconds, every, hits, trap, ... } plus any of the keys above
 *   hidden behind poisoned undead combo with spheres coins hpCost shield    what it asks for or costs
 *   act              a one-off that only combat.js knows how to do (steal, blink, dispel...)
 * `range: null` means as far as the weapon reaches. `effect` is the effect a buff leaves; `revives` marks what works on the fallen.
 * Type 'summon' is for calling and moving things, so a companion never casts those thinking they are blessings.
 */

const ALWAYS = 1e9; // toggles stay on until switched off

// ---- Words ------------------------------------------------------------------------------------------------------

const num = v => String(Math.round(v * 100) / 100);
const plus = v => (v < 0 ? num(v) : `+${num(v)}`);
const and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const span = s => (s >= ALWAYS ? 'until switched off' : `for ${num(s)} seconds`);
const each = (v, say) => Object.entries(v).map(([k, n]) => say(k, num(n)));
const cells = n => `${num(n)} cell${n === 1 ? '' : 's'}`;
const every = n => (n === 1 ? 'every second' : `every ${num(n)} seconds`);
const KIND = { undead: 'the undead', formless: 'formless things', fish: 'fish', human: 'humans' };
const kinds = k => KIND[k] ?? `${k}s`;
const WEAPON = { fist: 'bare hands', knuckle: 'knuckles', instrument: 'an instrument', axe: 'an axe' };
const weaponName = k => WEAPON[k] ?? `a ${k}`;

/** How each bonus reads. A bonus with no words here fails the tests, so nothing works in secret. */
const BONUS = {
  str: v => `${plus(v)} STR`, agi: v => `${plus(v)} AGI`, vit: v => `${plus(v)} VIT`, int: v => `${plus(v)} INT`,
  dex: v => `${plus(v)} DEX`, luk: v => `${plus(v)} LUK`, hp: v => `${plus(v)} max HP`, sp: v => `${plus(v)} max SP`,
  hpPct: v => `${plus(v)}% max HP`, spPct: v => `${plus(v)}% max SP`, atk: v => `${plus(v)} attack`,
  atkPct: v => `${plus(v)}% attack`, matkPct: v => `${plus(v)}% magic attack`, hit: v => `${plus(v)} hit`,
  flee: v => `${plus(v)} flee`, dodge: v => `${plus(v)}% perfect dodge`, crit: v => `${plus(v)}% critical chance`,
  critDmg: v => `${plus(v)}% critical damage`, def: v => `${plus(v)}% armour`, softDef: v => `${plus(v)} toughness`,
  defPct: v => `${plus(v)}% of all defence`, mdef: v => `${plus(v)}% magic armour`, aspd: v => `${plus(v)}% attack speed`,
  speed: v => `${plus(v)}% walking speed`, range: v => `${plus(v)} cells of bow range`, weight: v => `${plus(v)} carrying weight`,
  hpRegen: v => `${plus(v)} HP with every natural recovery`, spRegen: v => `${plus(v)} SP with every natural recovery`,
  regenPct: v => `${plus(v)}% natural HP recovery`, spRegenPct: v => `${plus(v)}% natural SP recovery`,
  castPct: v => `${v}% shorter casting`, delayPct: v => `${v}% shorter pause after skills`,
  block: v => `${v}% chance to block weapon blows`, reflect: v => `${v}% of melee damage goes back to the attacker`,
  cut: v => `${v}% less damage taken`, rangedCut: v => `${v}% less damage from arrows and thrown things`,
  hurtMore: v => `${v}% more damage taken`, double: v => `${v}% chance to strike twice`,
  offhand: v => `a dagger or sword in the other hand hits for ${v}%`, discount: v => `shops charge ${v}% less`,
  overcharge: v => `shops pay ${v}% more`, refine: v => `${plus(v)}% chance when refining past the safe limit`,
  freeCast: v => `walk at ${v}% speed while casting`, creep: v => `walk at ${v}% speed while hidden`,
  saveAmmo: v => `${v}% chance not to use up the arrow`, songPct: v => `songs last ${v}% longer`,
  falcon: v => `${plus(v)} damage on every falcon hit`, trap: v => `${plus(v)}% trap damage`, plant: v => `${plus(v)}% from your plants`,
  potion: v => `${plus(v)}% from potions you drink or throw`, snatch: v => `${v}% chance to steal with every weapon hit`,
  noSize: () => 'a monster\'s size no longer weakens the weapon', maxRoll: () => 'every blow lands at the weapon\'s full strength',
  steady: () => 'nothing breaks your casting or pushes you',
  counter: () => 'the next melee blow is turned aside and answered with a critical hit',
  weaponEl: v => `the weapon carries ${v}`, armourEl: v => `armour takes on ${v}`,
  vsRace: v => each(v, (k, n) => `+${n}% damage to ${kinds(k)}`),
  guardRace: v => each(v, (k, n) => `${n}% less damage from ${kinds(k)}`),
  resist: v => each(v, (k, n) => `${plus(+n)}% ${k} resistance`),
  effectOnHit: v => `${v.percent}% chance to ${INFLICT[v.id] ?? v.id} with every weapon hit`,
  autocast: v => `${v.percent}% chance with every weapon hit to cast a level ${v.lv} bolt at no cost`,
  triple: v => `${v.percent}% chance for an attack to become three blows worth ${v.pct}% in all`,
};
const INFLICT = {
  poison: 'poison', burn: 'burn', freeze: 'freeze', stun: 'stun', sleep: 'put to sleep', silence: 'silence', blind: 'blind',
  curse: 'curse', bleed: 'cause bleeding', slow: 'slow', provoke: 'enrage', root: 'hold in place',
};
const ILL = { blind: 'blindness', curse: 'curses', bleed: 'bleeding', slow: 'slowness', stun: 'stuns', freeze: 'freezing', root: 'snares' };
const bonusText = b => and(Object.entries(b).flatMap(([k, v]) => BONUS[k](v)));
const sum = (base, per = {}) => [base ? num(base) : '', ...Object.entries(per).map(([k, v]) =>
  `${num(v)} x ${{ lv: 'level', foeVit: 'the target\'s VIT' }[k] ?? k.toUpperCase()}`)].filter(Boolean).join(' + ');
const times = n => (n > 1 ? `${n} times for ` : '');
const apiece = n => (n > 1 ? ' each' : '');

/** One sentence per thing the skill does. */
function describe(k, f, lv, inZone = false) {
  const out = [], el = part => { const e = part.el ?? k.element; return e && e !== 'neutral' ? `${e} ` : ''; };
  const where = k.area && !inZone ? ` to everything within ${cells(k.area)}` : '';
  if (f.hidden) out.push('Only works while hidden.');
  if (f.behind) out.push('Only works while hidden, or on a foe that is helpless or busy with someone else.');
  if (f.poisoned) out.push('Only works on a poisoned foe.');
  if (f.undead) out.push('Only works on the undead.');
  if (f.vs) out.push(`Only harms ${and(f.vs)} foes.`);
  if (f.shield && k.type !== 'passive') out.push('Needs a shield.');
  if (f.combo) out.push(`Only right after ${{ 'combo-1': 'Triple Blow', 'combo-2': 'Chain Blows' }[f.combo]}.`);
  if (f.with) out.push(`Needs ${SKILLS[f.with].name} to be active.`);
  if (f.spheres) out.push(`Uses ${f.spheres} spirit light${f.spheres > 1 ? 's' : ''}.`);
  if (f.coins) out.push(`Costs ${f.coins} coins.`);
  if (f.hpCost) out.push(`Costs ${f.hpCost}% of max HP.`);
  if (f.hit) {
    const h = f.hit, worth = h.max ? `anywhere from ${h.pct}% to ${h.max}%` : `${num(h.pct)}%`;
    const n = h.bySize ? 'Hits small foes once, medium twice and large three times, for ' : h.perSphere ? 'Each light hits for ' : `Hits ${times(h.n)}`;
    out.push(`${n}${worth} ${el(h)}weapon damage${h.bySize ? ' each' : apiece(h.n)}${where}.`);
    if (h.perSp) out.push(`Uses all SP, and every point adds ${h.perSp}%.`);
    if (h.flat) out.push(`Adds ${h.flat} damage that armour can't stop.`);
    if (h.acc) out.push(`${plus(h.acc)}% accuracy.`);
    if (h.sure) out.push('Never misses.');
    if (h.noDef) out.push('Ignores defence.');
    if (h.crit) out.push('Always a critical hit.');
  }
  if (f.magic) out.push(`${times(f.magic.n) ? `Strikes ${times(f.magic.n)}` : 'Deals '}${num(f.magic.pct)}% ${el(f.magic)}magic damage${apiece(f.magic.n)}${where}.`);
  if (f.misc) out.push(`Deals ${f.misc.n > 1 ? `${f.misc.n} hits of ` : ''}${sum(f.misc.base, f.misc.per)} ${el(f.misc)}damage that ignores defence${where}.`);
  if (f.push) out.push(`Pushes back ${cells(f.push)}.`);
  if (where && !f.hit && !f.magic && !f.misc && !f.party && !f.zone) out.push(`Reaches every foe within ${cells(k.area)}.`);
  for (const i of f.inflict ?? []) {
    if (i.percent <= 0) continue;
    const word = i.percent >= 100 ? `Will ${INFLICT[i.id]}` : `${num(i.percent)}% chance to ${INFLICT[i.id]}`;
    const extra = i.id === 'slow' ? ` by ${i.power}%` : i.id === 'burn' || i.id === 'bleed' ? ` (${i.power} damage a second)`
      : i.id === 'provoke' ? ` (its attack +${2 + 3 * i.power}%, its defence -${5 + 5 * i.power}%)` : '';
    out.push(`${word}${extra} for ${num(i.seconds)} seconds.`);
  }
  if (f.debuff && !f.sentence) out.push(`${f.debuff.percent >= 100 ? '' : `${num(f.debuff.percent)}% chance: `}${bonusText(f.bonus)} ${span(f.debuff.seconds)}.`);
  if (f.heal) out.push(`Restores ${sum(f.heal.base, f.heal.per)} HP.`);
  if (f.healPct) out.push(`Restores ${f.healPct}% of max HP.`);
  if (f.sp) out.push(`Restores ${sum(f.sp.base, f.sp.per)} SP.`);
  if (f.revive) out.push(`Brings a fallen companion back with ${f.revive}% HP.`);
  if (f.cure) out.push(`Cures ${and(f.cure.map(c => ILL[c] ?? c))}.`);
  if (f.aegis) out.push(`Absorbs damage up to ${f.aegis}% of the target's max HP, for ${f.buff} seconds.`);
  if (f.guardian) out.push(`Damage meant for them comes to you instead, for ${f.buff} seconds.`);
  if (f.sentence) out.push(`The next blow or spell that hits them does double damage, within ${f.debuff.seconds} seconds.`);
  if (f.unseen) out.push(`Monsters can't see you ${span(f.buff)}.${f.rooted ? ' You can\'t walk meanwhile.' : ''}`);
  if (f.gather) out.push(`Gathers spirit lights until ${f.gather} float${f.gather > 1 ? '' : 's'} around you. They stay ${span(f.buff)}.`);
  if (f.bonus && !f.debuff && !f.zone) {
    const cond = f.when ? `With ${f.when.map(weaponName).join(' or ')}: ` : f.shield && k.type === 'passive' ? 'With a shield: ' : f.below ? `Below ${f.below}% HP: ` : '';
    const who = f.party ? `${k.job === 'monster' ? 'All of its kind' : 'The whole party'} within ${cells(k.area)}: ` : '';
    out.push(`${cond}${who}${bonusText(f.bonus)}${f.buff ? ` ${span(f.buff)}` : ''}.`);
  }
  if (f.drain) out.push(`Uses ${num(f.drain)} SP a second.`);
  if (f.say) out.push(f.say);
  if (f.zone) {
    const z = f.zone;
    if (z.trap) out.push(`Waits ${z.seconds} seconds for a foe to step on it, then hits everything within ${cells(k.area)}. Up to ${z.limit} at once.`);
    else if (z.follow) out.push('Stays with you until called back.');
    else out.push(`Lasts ${num(z.seconds)} seconds, ${cells(k.area)} around${z.hits ? `, or until it has worked ${z.hits} times` : ''}.${z.limit > 1 ? ` Up to ${z.limit} at once.` : ''}`);
    if (z.every && !z.buff && !z.trap && !z.wall) out.push(`${z.single ? 'Goes for the nearest foe' : z.rain ? `Something falls on a random spot (${cells(z.rain)} around)` : 'Works'} ${every(z.every)}.`);
    if (z.guard) out.push({ melee: 'Melee blows can\'t reach anyone inside.', ranged: 'Arrows and thrown things can\'t reach anyone inside.', magic: 'No magic works on or from inside it, friend or foe, and ground magic there goes out.' }[z.guard]);
    if (f.bonus) out.push(`${z.foes ? 'Foes' : 'Friends'} inside: ${bonusText(f.bonus)}.`);
    out.push(...describe(k, z, lv, true));
  }
  return out.map(s => s[0].toUpperCase() + s.slice(1));
}

// ---- Building the list ------------------------------------------------------------------------------------------

export const SKILLS = {};
const line = v => (Array.isArray(v) ? lv => Math.round((v[0] + v[1] * lv) * 100) / 100 : () => v ?? 0);
const COLOUR = { water: '#6fb7e8', earth: '#a9814a', fire: '#e8622f', wind: '#d9d94a', poison: '#8a4fb0', holy: '#fff0b0', shadow: '#4a3560', ghost: '#b9b3e6', undead: '#6d7a5a', neutral: '#d8d2c4' };
let tree = null; // class the next skills belong to

/** at: [row, col]. o: { needs, range, area, element, sp, cast, delay, cooldown, weapons, group, shape, colour }; [a, b] means a + b x level. */
function skill(id, name, max, type, target, at, o, fx, words) {
  if (SKILLS[id]) throw new Error(`Two skills are called ${id}`);
  const known = [];
  const k = SKILLS[id] = {
    id, name, job: tree, max, type, target, needs: o.needs ?? {}, row: at[0], col: at[1],
    range: o.range ?? (target === 'self' || type === 'passive' ? 0 : null), area: o.area ?? 0, element: o.element ?? null,
    sp: line(o.sp), cast: line(o.cast), delay: line(o.delay), cooldown: line(o.cooldown), weapons: o.weapons ?? null, group: o.group ?? null,
    effect: o.effect ?? id, revives: !!fx(1).revive,
    look: { shape: o.shape ?? 'star', colour: o.colour ?? COLOUR[o.element ?? 'neutral'] },
    fx: lv => (known[lv] ??= fx(lv)), // asked for many times a second; the answer never changes
    text: lv => [words, ...describe(k, k.fx(lv), lv)].join(' '),
  };
}
const passive = (id, name, max, at, needs, shape, fx, words) => skill(id, name, max, 'passive', null, at, { needs, shape }, fx, words);
const SPELL = 9; // cells most magic reaches

// ---- Novice -----------------------------------------------------------------------------------------------------
tree = 'novice';
passive('field-training', 'Field Training', 5, [0, 0], {}, 'boot', lv => ({ bonus: { hp: 8 * lv, hit: lv } }), 'Long walks and short lessons.');
skill('first-aid', 'First Aid', 3, 'heal', 'self', [0, 1], { sp: [2, 1], delay: 1, cooldown: 4, shape: 'heart', colour: '#d95f5f' },
  lv => ({ heal: { base: 5 + 10 * lv } }), 'A clean cloth and a firm knot.');
skill('play-dead', 'Play Dead', 1, 'toggle', 'self', [1, 1], { needs: { 'first-aid': 1 }, sp: 5, delay: 0.5, shape: 'skull' },
  () => ({ buff: ALWAYS, unseen: true, rooted: true }), 'Lie down and think about nothing.');

// ---- Swordsman --------------------------------------------------------------------------------------------------
tree = 'swordsman';
passive('sword-mastery', 'Sword Mastery', 10, [0, 0], {}, 'sword', lv => ({ when: ['sword', 'dagger'], bonus: { atk: 4 * lv } }), 'The short blade, properly held.');
skill('bash', 'Bash', 10, 'attack', 'foe', [0, 1], { sp: [7, 0.8], shape: 'sword', colour: '#d94f3a' },
  lv => ({ hit: { pct: 110 + 32 * lv, acc: 5 * lv }, inflict: [{ id: 'stun', percent: Math.max(0, 5 * (lv - 5)), seconds: 4 }] }), 'One honest, heavy blow.');
skill('provoke', 'Provoke', 10, 'debuff', 'foe', [0, 2], { range: 9, sp: [3, 1], delay: 1, shape: 'fist', colour: '#e05050' },
  lv => ({ inflict: [{ id: 'provoke', percent: 50 + 5 * lv, seconds: 30, power: lv }] }), 'Say something about its mother.');
passive('iron-constitution', 'Iron Constitution', 10, [0, 3], {}, 'heart', lv => ({ bonus: { hpRegen: 5 * lv } }), 'Wounds close a little faster than they should.');
passive('greatsword-mastery', 'Greatsword Mastery', 10, [1, 0], { 'sword-mastery': 1 }, 'greatsword', lv => ({ when: ['greatsword'], bonus: { atk: 4 * lv } }), 'Let the weight do the talking.');
skill('burning-arc', 'Burning Arc', 10, 'attack', 'self', [1, 1], { needs: { bash: 5 }, area: 2, element: 'fire', sp: [10, 1], delay: 2, shape: 'flame' },
  lv => ({ hit: { pct: 100 + 20 * lv, acc: 10 * lv }, push: 2 }), 'A full turn with the blade alight.');
skill('stand-fast', 'Stand Fast', 10, 'buff', 'self', [1, 2], { needs: { provoke: 5 }, sp: 10, delay: 0.5, cooldown: 30, shape: 'shield' },
  lv => ({ buff: 10 + 3 * lv, bonus: { def: lv, mdef: lv, steady: true } }), 'Plant both feet.');
passive('shield-drill', 'Shield Drill', 5, [1, 3], { 'iron-constitution': 3 }, 'shield', lv => ({ shield: true, bonus: { def: lv } }), 'Hours of standing still behind a plank.');
skill('shoulder-charge', 'Shoulder Charge', 5, 'attack', 'foe', [2, 1], { needs: { bash: 3, 'burning-arc': 1 }, range: 6, sp: [10, 1], delay: 1, cooldown: 5, shape: 'boot' },
  lv => ({ act: 'charge', hit: { pct: 110 + 20 * lv }, inflict: [{ id: 'stun', percent: 6 * lv, seconds: 3 }], say: 'Closes the distance first.' }), 'Arrive before the greeting.');
passive('last-stand', 'Last Stand', 5, [2, 2], { provoke: 5, 'iron-constitution': 3 }, 'flame', lv => ({ below: 25, bonus: { atkPct: 6 * lv, aspd: 2 * lv } }), 'Cornered is a kind of courage.');

// ---- Mage -------------------------------------------------------------------------------------------------------
tree = 'mage';
passive('clear-mind', 'Clear Mind', 10, [0, 0], {}, 'moon', lv => ({ bonus: { spRegen: 3 * lv } }), 'Breathe. Count. Begin again.');
const bolt = (id, name, col, element, shape, words) => skill(id, name, 10, 'magic', 'foe', [0, col],
  { range: SPELL, element, sp: [10, 2], cast: [0.5, 0.25], delay: [0.8, 0.1], shape }, lv => ({ magic: { pct: 100, n: lv } }), words);
bolt('fire-bolt', 'Fire Bolt', 1, 'fire', 'flame', 'Small fires, falling point first.');
bolt('ice-bolt', 'Ice Bolt', 2, 'water', 'ice', 'Winter in the shape of nails.');
bolt('lightning-bolt', 'Lightning Bolt', 3, 'wind', 'bolt', 'The sky keeps its promises.');
skill('spirit-dart', 'Spirit Dart', 10, 'magic', 'foe', [0, 4], { range: SPELL, element: 'ghost', sp: [8, 1.5], cast: 0.5, delay: [1, 0.05], shape: 'star' },
  lv => ({ magic: { pct: 100, n: Math.ceil(lv / 2) } }), 'Pale lights that already know the way.');
skill('fireball', 'Fireball', 10, 'magic', 'foe', [1, 1], { needs: { 'fire-bolt': 4 }, range: SPELL, area: 2.5, element: 'fire', sp: 25, cast: [1.6, -0.05], delay: 1, shape: 'flame' },
  lv => ({ magic: { pct: 70 + 10 * lv } }), 'Subtlety was never the point.');
skill('frost-lance', 'Frost Lance', 10, 'magic', 'foe', [1, 2], { needs: { 'ice-bolt': 5 }, range: SPELL, element: 'water', sp: [26, -1], cast: 0.8, delay: 1.5, shape: 'ice' },
  lv => ({ magic: { pct: 100 + 10 * lv }, inflict: [{ id: 'freeze', percent: 35 + 3 * lv, seconds: 1.5 * lv }] }), 'A straight line of cold.');
skill('thunderstorm', 'Thunderstorm', 10, 'magic', 'ground', [1, 3], { needs: { 'lightning-bolt': 4 }, range: SPELL, area: 2.5, element: 'wind', sp: [24, 4], cast: [0.5, 0.3], delay: 2, shape: 'bolt' },
  lv => ({ magic: { pct: 80, n: lv } }), 'Borrow one cloud. Return it empty.');
skill('mind-burst', 'Mind Burst', 10, 'magic', 'foe', [1, 4], { needs: { 'spirit-dart': 2 }, range: SPELL, area: 1.5, element: 'ghost', sp: [9, 1], cast: 0.5, delay: 1, shape: 'eye' },
  lv => ({ magic: { pct: 70 + 10 * lv } }), 'A loud thought, aimed.');
skill('fire-wall', 'Fire Wall', 10, 'ground', 'ground', [2, 1], { needs: { fireball: 5 }, range: SPELL, area: 1.2, element: 'fire', sp: 40, cast: [2.1, -0.15], delay: 0.5, shape: 'flame' },
  lv => ({ zone: { seconds: 4 + lv, every: 0.3, hits: 2 + lv, limit: 3, magic: { pct: 50 }, push: 1 } }), 'Come closer, if you like.');
skill('rune-wall', 'Rune Wall', 5, 'ground', 'ground', [2, 4], { needs: { 'mind-burst': 5, 'spirit-dart': 5 }, range: SPELL, area: 1, sp: [32, -1], cast: [3.5, -0.5], delay: 0.5, shape: 'shieldglow', colour: '#c08cf0' },
  lv => ({ zone: { seconds: 5 + 5 * lv, hits: 1 + 2 * lv, limit: 3, guard: 'melee' } }), 'Letters no sword can read past.');

// ---- Archer -----------------------------------------------------------------------------------------------------
tree = 'archer';
passive('keen-eyes', 'Keen Eyes', 10, [0, 0], {}, 'eye', lv => ({ bonus: { dex: lv } }), 'You see the feather, not the bird.');
skill('double-shot', 'Double Shot', 10, 'attack', 'foe', [0, 1], { weapons: ['bow'], sp: 15, delay: 0.3, shape: 'arrow' },
  lv => ({ hit: { pct: 75 + 7 * lv, n: 2 } }), 'Two arrows, one breath.');
passive('steady-hands', 'Steady Hands', 5, [0, 2], {}, 'hand', lv => ({ when: ['bow'], bonus: { crit: 2 * lv } }), 'No coffee before noon.');
passive('fletcher', 'Fletcher', 5, [0, 3], {}, 'feather', lv => ({ when: ['bow'], bonus: { atk: 2 * lv, saveAmmo: 10 * lv } }), 'Good arrows come back.');
passive('far-sight', 'Far Sight', 10, [1, 0], { 'keen-eyes': 3 }, 'eye', lv => ({ when: ['bow'], bonus: { range: 0.3 * lv, hit: lv } }), 'The horizon is a suggestion.');
skill('arrow-shower', 'Arrow Shower', 10, 'attack', 'ground', [1, 1], { needs: { 'double-shot': 5 }, weapons: ['bow'], area: 2.5, sp: 15, delay: 1, shape: 'arrow', colour: '#c9b26a' },
  lv => ({ hit: { pct: 75 + 10 * lv }, push: 2 }), 'Aim up. Look away.');
skill('pinning-shot', 'Pinning Shot', 5, 'attack', 'foe', [1, 2], { needs: { 'double-shot': 3 }, weapons: ['bow'], sp: [9, 1], delay: 1, shape: 'arrow', colour: '#7fa3c9' },
  lv => ({ hit: { pct: 110 + 10 * lv }, inflict: [{ id: 'slow', percent: 50 + 10 * lv, seconds: 4 + lv, power: 50 }] }), 'Through the paw, into the turf.');
skill('kindled-arrow', 'Kindled Arrow', 5, 'attack', 'foe', [1, 3], { needs: { fletcher: 2 }, weapons: ['bow'], element: 'fire', sp: [10, 1], cast: 0.5, delay: 1, shape: 'flame' },
  lv => ({ hit: { pct: 120 + 15 * lv }, inflict: [{ id: 'burn', percent: 40 + 8 * lv, seconds: 5, power: 6 * lv }] }), 'Oil, a rag, a spark.');
skill('focus', 'Focus', 10, 'buff', 'self', [2, 0], { needs: { 'far-sight': 1 }, sp: [20, 3], delay: 0.5, shape: 'eye', colour: '#f0c850' },
  lv => ({ buff: 40 + 20 * lv, bonus: { dex: 1 + lv, agi: 1 + lv } }), 'The rest of the world gets quiet.');
skill('repelling-shot', 'Repelling Shot', 5, 'attack', 'foe', [2, 1], { needs: { 'arrow-shower': 3 }, weapons: ['bow'], sp: 15, cast: 0.8, delay: 1, shape: 'arrow', colour: '#e08a5a' },
  lv => ({ hit: { pct: 120 + 15 * lv }, push: 2 + lv }), 'A polite request for distance.');

// ---- Acolyte ----------------------------------------------------------------------------------------------------
tree = 'acolyte';
skill('heal', 'Heal', 10, 'heal', 'friend', [0, 0], { range: SPELL, sp: [10, 3], delay: 1, element: 'holy', shape: 'heart', colour: '#7fd98a' },
  lv => ({ heal: { base: 0, per: { int: 0.8 + 0.7 * lv, lv: 0.8 + 0.7 * lv } } }), 'Warm hands, and something behind them.');
passive('divine-protection', 'Divine Protection', 10, [0, 1], {}, 'cross', lv => ({ bonus: { guardRace: { undead: 3 * lv, demon: 3 * lv } } }), 'Old words against old things.');
skill('holy-light', 'Holy Light', 5, 'magic', 'foe', [0, 2], { range: SPELL, element: 'holy', sp: [12, 2], cast: 1.2, delay: 0.8, shape: 'sun' },
  lv => ({ magic: { pct: 170 + 36 * lv } }), 'A small noon, thrown.');
skill('homeward', 'Homeward', 1, 'summon', 'self', [0, 3], { sp: 25, cast: 3, delay: 2, cooldown: 60, shape: 'wing', colour: '#9fd4f0' },
  () => ({ act: 'warp', say: 'Takes the whole party home.' }), 'Think of the front door.');
skill('cure', 'Cure', 1, 'heal', 'friend', [1, 0], { needs: { heal: 2 }, range: SPELL, sp: 15, delay: 1, shape: 'herb', colour: '#9be0c0' },
  () => ({ cure: ['silence', 'blind', 'curse', 'slow'] }), 'Clears the eyes, the tongue and the mood.');
passive('demon-bane', 'Demon Bane', 10, [1, 1], { 'divine-protection': 3 }, 'sun', lv => ({ bonus: { vsRace: { undead: 3 * lv, demon: 3 * lv } } }), 'You know where they are weak. They know you know.');
skill('blessing', 'Blessing', 10, 'buff', 'friend', [1, 2], { needs: { 'divine-protection': 5 }, range: SPELL, sp: [24, 4], delay: 1, element: 'holy', shape: 'star' },
  lv => ({ buff: 60 + 24 * lv, bonus: { str: lv, int: lv, dex: lv } }), 'May the day go your way.');
skill('swift-step', 'Swift Step', 10, 'buff', 'friend', [1, 3], { needs: { heal: 3 }, range: SPELL, sp: [15, 3], cast: 1, delay: 1, shape: 'boot', colour: '#8ed0f0' },
  lv => ({ buff: 60 + 20 * lv, bonus: { agi: 2 + lv, speed: 25 } }), 'The road shortens itself.');
skill('arrow-ward', 'Arrow Ward', 1, 'ground', 'ground', [2, 0], { needs: { heal: 4, cure: 1 }, range: SPELL, area: 1.5, sp: 25, delay: 0.5, shape: 'wind', colour: '#bfe8d0' },
  () => ({ zone: { seconds: 10, limit: 2, guard: 'ranged' } }), 'The air declines.');
skill('prayer-shield', 'Prayer Shield', 10, 'buff', 'self', [2, 2], { needs: { 'divine-protection': 3, blessing: 1 }, area: 14, sp: [20, 3], cast: 0.5, delay: 2, shape: 'shieldglow', element: 'holy' },
  lv => ({ party: true, buff: 60 + 24 * lv, bonus: { softDef: 3 * lv } }), 'Said together, it holds better.');
skill('heavy-step', 'Heavy Step', 10, 'debuff', 'foe', [2, 3], { needs: { 'swift-step': 1 }, range: SPELL, sp: [13, 2], cast: 1, delay: 1, shape: 'boot', colour: '#7a6a8a' },
  lv => ({ debuff: { percent: 50 + 4 * lv, seconds: 30 + 9 * lv }, bonus: { agi: -2 - lv, speed: -25 } }), 'Every yard becomes uphill.');

// ---- Thief ------------------------------------------------------------------------------------------------------
tree = 'thief';
passive('double-attack', 'Double Attack', 10, [0, 0], {}, 'dagger', lv => ({ when: ['dagger'], bonus: { double: 5 * lv, hit: lv } }), 'The second one is free.');
passive('quick-feet', 'Quick Feet', 10, [0, 1], {}, 'boot', lv => ({ bonus: { flee: 3 * lv } }), 'Not being there is a skill.');
skill('steal', 'Steal', 10, 'debuff', 'foe', [0, 2], { range: 1.8, sp: 10, delay: 0.8, shape: 'hand', colour: '#d9b04a' },
  lv => ({ act: 'steal', percent: 10 + 5 * lv, say: `${10 + 5 * lv}% chance to take something it carries, better with DEX. Each monster can be robbed once and won't notice.` }), 'It wasn\'t using it.');
skill('envenom', 'Envenom', 10, 'attack', 'foe', [0, 3], { element: 'poison', sp: 12, delay: 0.3, shape: 'poison' },
  lv => ({ hit: { pct: 130, flat: 18 * lv }, inflict: [{ id: 'poison', percent: 10 + 4 * lv, seconds: 10 + 2 * lv }] }), 'A scratch is plenty.');
skill('sand-throw', 'Sand Throw', 5, 'attack', 'foe', [1, 0], { range: 2, element: 'earth', sp: 9, delay: 1, shape: 'hand' },
  lv => ({ hit: { pct: 100 + 10 * lv }, inflict: [{ id: 'blind', percent: 15 + 5 * lv, seconds: 12 }] }), 'Rules are for people with better armour.');
skill('back-slide', 'Back Slide', 1, 'summon', 'self', [1, 1], { needs: { 'quick-feet': 2 }, sp: 7, delay: 0.3, shape: 'wind' },
  () => ({ act: 'backslide', cells: 5, say: 'Slides 5 cells backwards.' }), 'Leave the conversation.');
skill('conceal', 'Hide', 10, 'toggle', 'self', [1, 2], { needs: { steal: 5 }, sp: 10, delay: 0.5, shape: 'eye', colour: '#5a4a6a' },
  lv => ({ buff: 30 * lv, unseen: true, rooted: true, drain: 0.25 }), 'Be a shadow with opinions.');
skill('antidote', 'Antidote', 1, 'heal', 'friend', [1, 3], { needs: { envenom: 3 }, range: SPELL, sp: 10, delay: 0.5, shape: 'herb', colour: '#7ac07a' },
  () => ({ cure: ['poison', 'bleed'] }), 'You had better know this one too.');
skill('stone-fling', 'Stone Fling', 3, 'attack', 'foe', [2, 0], { needs: { 'sand-throw': 1 }, range: 7, sp: 2, delay: 0.6, shape: 'ore' },
  lv => ({ misc: { base: 20 + 15 * lv }, inflict: [{ id: 'stun', percent: 3 + 2 * lv, seconds: 3 }] }), 'The oldest weapon there is.');

// ---- Merchant ---------------------------------------------------------------------------------------------------
tree = 'merchant';
passive('pack-mule', 'Pack Mule', 10, [0, 0], {}, 'cloth', lv => ({ bonus: { weight: 200 * lv } }), 'Straps, balance, stubbornness.');
passive('axe-training', 'Axe Training', 10, [0, 1], {}, 'axe', lv => ({ when: ['axe', 'mace'], bonus: { atk: 4 * lv } }), 'The tool and the weapon are the same thing.');
skill('coin-strike', 'Coin Strike', 10, 'attack', 'foe', [0, 2], { sp: 5, shape: 'coin', colour: '#f0c040' },
  lv => ({ coins: 20 * lv, hit: { pct: 100 + 50 * lv } }), 'Put your money where your axe is.');
skill('quick-tonic', 'Quick Tonic', 5, 'heal', 'friend', [0, 3], { range: 5, sp: [4, 1], delay: 1, cooldown: 3, shape: 'potion', colour: '#e07a7a' },
  lv => ({ coins: 4 * lv, heal: { base: 40 * lv, per: { vit: lv } } }), 'Shop price. No discount for the wounded.');
passive('discount', 'Discount', 10, [1, 0], { 'pack-mule': 3 }, 'coin', lv => ({ bonus: { discount: 4 + 2 * lv } }), 'You know what it really costs.');
skill('pack-swing', 'Pack Swing', 5, 'attack', 'foe', [1, 1], { needs: { 'axe-training': 2 }, range: 2, area: 1.8, sp: 12, delay: 0.8, shape: 'cloth' },
  lv => ({ hit: { pct: 140 + 30 * lv }, push: 2 }), 'Everything you own, at speed.');
skill('loud-boast', 'Loud Boast', 5, 'buff', 'self', [1, 2], { needs: { 'coin-strike': 2 }, sp: 8, delay: 0.5, shape: 'music', colour: '#e09040' },
  lv => ({ buff: 300, bonus: { str: lv, hit: 2 * lv } }), 'Volume is a kind of confidence.');
passive('overcharge', 'Overcharge', 10, [2, 0], { discount: 3 }, 'coin', lv => ({ bonus: { overcharge: 4 + 2 * lv } }), 'It has sentimental value. To you.');
skill('scatter-coins', 'Scatter Coins', 5, 'debuff', 'self', [2, 2], { needs: { 'coin-strike': 5 }, area: 3, sp: 15, delay: 1.5, cooldown: 8, shape: 'coin' },
  lv => ({ coins: 30 * lv, inflict: [{ id: 'stun', percent: 25 + 8 * lv, seconds: 3 }] }), 'Even beasts look down when it rains gold.');

// ---- Knight -----------------------------------------------------------------------------------------------------
tree = 'knight';
passive('spear-mastery', 'Spear Mastery', 10, [0, 0], {}, 'spear', lv => ({ when: ['spear'], bonus: { atk: 4 * lv } }), 'Reach is a virtue.');
skill('quickblade', 'Quickblade', 10, 'buff', 'self', [0, 1], { needs: { 'greatsword-mastery': 1 }, weapons: ['greatsword'], sp: [14, 3], delay: 0.5, shape: 'greatsword', colour: '#f0d060' },
  lv => ({ buff: 30 * lv, bonus: { aspd: 30 } }), 'The great blade forgets what it weighs.');
skill('battle-cry', 'Battle Cry', 5, 'buff', 'self', [0, 2], { needs: { provoke: 5 }, area: 14, sp: [15, 3], delay: 1, shape: 'music', colour: '#d95040' },
  lv => ({ party: true, buff: 60 + 12 * lv, bonus: { atkPct: 2 * lv, hit: 3 * lv } }), 'They can hear it in the next valley.');
passive('long-march', 'Long March', 5, [0, 3], { 'iron-constitution': 3 }, 'boot', lv => ({ bonus: { speed: 4 * lv, weight: 200 * lv } }), 'You have walked further, carrying more.');
skill('skewer', 'Skewer', 10, 'attack', 'foe', [1, 0], { needs: { 'spear-mastery': 1 }, weapons: ['spear'], sp: 7, shape: 'spear' },
  lv => ({ hit: { pct: 100 + 10 * lv, acc: 5 * lv, bySize: true } }), 'The bigger they are, the longer it takes to go through.');
skill('blade-guard', 'Blade Guard', 10, 'buff', 'self', [1, 1], { needs: { quickblade: 5 }, weapons: ['greatsword'], sp: 50, delay: 0.5, shape: 'shieldglow' },
  lv => ({ buff: 15 + 5 * lv, bonus: { block: 20 + 3 * lv } }), 'Hard to hit what is behind all that steel.');
skill('answering-blade', 'Answering Blade', 5, 'buff', 'self', [1, 2], { needs: { 'greatsword-mastery': 1 }, sp: 3, delay: 0.3, cooldown: [7, -1], shape: 'sword', colour: '#9fc0f0' },
  lv => ({ buff: 1 + lv, bonus: { counter: true } }), 'Wait for it.');
skill('spear-cast', 'Spear Cast', 5, 'attack', 'foe', [2, 0], { needs: { skewer: 5 }, weapons: ['spear'], range: 9, sp: 10, delay: 1, shape: 'spear', colour: '#b0c4d8' },
  lv => ({ hit: { pct: 100 + 50 * lv } }), 'You will want it back.');
skill('rolling-blow', 'Rolling Blow', 10, 'attack', 'foe', [2, 1], { needs: { bash: 10, 'burning-arc': 3, quickblade: 5 }, area: 2, sp: [12, 1], delay: 0.7, shape: 'greatsword' },
  lv => ({ hit: { pct: 100 + 40 * lv }, push: 1 }), 'Hit one into the next.');
skill('long-sweep', 'Long Sweep', 10, 'attack', 'foe', [3, 0], { needs: { skewer: 3, 'spear-cast': 1 }, weapons: ['spear'], area: 2.5, sp: 12, cast: 0.7, delay: 0.7, shape: 'spear', colour: '#d8c070' },
  lv => ({ hit: { pct: 100 + 30 * lv }, push: 2 }), 'Clear the field like a table.');
skill('faultline', 'Faultline', 5, 'attack', 'self', [3, 1], { needs: { 'rolling-blow': 5 }, area: 3.5, element: 'earth', sp: [20, 4], cast: 0.5, delay: 1, cooldown: 8, shape: 'ore' },
  lv => ({ hit: { pct: 150 + 50 * lv }, inflict: [{ id: 'stun', percent: 20 + 8 * lv, seconds: 4 }] }), 'Strike the one thing everybody is standing on.');

// ---- Crusader ---------------------------------------------------------------------------------------------------
tree = 'crusader';
passive('faith', 'Faith', 10, [0, 0], {}, 'cross', lv => ({ bonus: { hp: 150 * lv, resist: { holy: 4 * lv } } }), 'It holds when armour doesn\'t.');
skill('raised-guard', 'Raised Guard', 10, 'buff', 'self', [0, 1], { sp: [12, 2], delay: 0.5, shape: 'shield' },
  lv => ({ shield: true, buff: 300, bonus: { block: 3 * lv } }), 'Elbow in, chin down.');
passive('bane-of-night', 'Bane of Night', 10, [0, 2], {}, 'moon', lv => ({ bonus: { vsRace: { undead: 2 * lv, demon: 2 * lv } } }), 'Some things should not walk.');
skill('lay-on-hands', 'Lay on Hands', 5, 'heal', 'friend', [0, 3], { range: 3, sp: [15, 4], cast: 0.5, delay: 1, element: 'holy', shape: 'hand' },
  lv => ({ heal: { base: 0, per: { int: lv, lv, vit: lv } } }), 'Armoured gloves, gentle anyway.');
skill('holy-cross', 'Holy Cross', 10, 'attack', 'foe', [1, 0], { needs: { faith: 3 }, element: 'holy', sp: [10, 1], shape: 'cross' },
  lv => ({ hit: { pct: 50 + 17.5 * lv, n: 2 }, inflict: [{ id: 'blind', percent: 3 * lv, seconds: 10 }] }), 'Down, then across.');
skill('shield-bash', 'Shield Bash', 5, 'attack', 'foe', [1, 1], { needs: { 'raised-guard': 3 }, range: 2, sp: 10, delay: 0.7, shape: 'shield', colour: '#d8a040' },
  lv => ({ shield: true, hit: { pct: 100 + 20 * lv }, push: 1, inflict: [{ id: 'stun', percent: 15 + 5 * lv, seconds: 3 }] }), 'It has two uses.');
skill('ward-of-dawn', 'Ward of Dawn', 5, 'buff', 'friend', [1, 2], { needs: { faith: 5, 'bane-of-night': 3 }, range: SPELL, sp: 30, cast: 1, delay: 1, element: 'holy', shape: 'sun' },
  lv => ({ buff: 180, bonus: { guardRace: { demon: 5 * lv, undead: 5 * lv }, resist: { shadow: 5 * lv, holy: 5 * lv } } }), 'Morning, a little early.');
skill('grand-cross', 'Grand Cross', 10, 'attack', 'self', [2, 0], { needs: { 'holy-cross': 6, faith: 5 }, area: 3, element: 'holy', sp: [30, 7], cast: 2, delay: 1.5, shape: 'cross', colour: '#fff6d0' },
  lv => ({ hpCost: 15, hit: { pct: 100 + 20 * lv, sure: true }, magic: { pct: 100 + 20 * lv }, inflict: [{ id: 'blind', percent: 3 * lv, seconds: 10 }] }), 'It asks something of you first.');
skill('shield-throw', 'Shield Throw', 5, 'attack', 'foe', [2, 1], { needs: { 'shield-bash': 3 }, range: 9, sp: 12, delay: 0.7, shape: 'shield' },
  lv => ({ shield: true, hit: { pct: 100 + 30 * lv } }), 'It comes back. Usually.');
skill('mirror-shield', 'Mirror Shield', 10, 'buff', 'self', [2, 2], { needs: { 'shield-throw': 3 }, sp: [35, 5], delay: 0.5, shape: 'shieldglow' },
  lv => ({ shield: true, buff: 300, bonus: { reflect: 10 + 3 * lv } }), 'Polished until they see themselves.');
skill('bulwark', 'Bulwark', 5, 'toggle', 'self', [2, 3], { needs: { 'shield-throw': 1 }, sp: 30, delay: 0.5, shape: 'shield', colour: '#8090a0' },
  lv => ({ shield: true, buff: ALWAYS, bonus: { rangedCut: 5 + 15 * lv, speed: -35 + 5 * lv } }), 'A small moving wall.');
skill('sworn-shield', 'Sworn Shield', 5, 'buff', 'friend', [3, 1], { needs: { 'grand-cross': 1, 'mirror-shield': 1 }, range: 10, sp: 25, cast: 1, delay: 1, element: 'holy', shape: 'heart' },
  lv => ({ guardian: true, others: true, buff: 15 + 15 * lv, say: 'You both have to stay within 12 cells.' }), 'Whatever comes for them comes to you.');

// ---- Wizard -----------------------------------------------------------------------------------------------------
tree = 'wizard';
skill('earth-spike', 'Earth Spike', 5, 'magic', 'foe', [0, 0], { range: SPELL, element: 'earth', sp: [10, 2], cast: [0.3, 0.3], delay: 0.7, shape: 'ore' },
  lv => ({ magic: { pct: 100, n: lv } }), 'The ground has teeth.');
skill('thunder-orb', 'Thunder Orb', 10, 'magic', 'foe', [0, 1], { needs: { 'lightning-bolt': 5 }, range: SPELL, element: 'wind', sp: [18, 4.5], cast: [1, 0.25], delay: 0.7, shape: 'bolt', colour: '#f0f080' },
  lv => ({ magic: { pct: 75, n: 2 + lv }, push: 2 }), 'Round, patient, and very angry.');
skill('frost-nova', 'Frost Nova', 10, 'magic', 'self', [0, 2], { needs: { 'frost-lance': 1 }, area: 2.5, element: 'water', sp: [47, -2], cast: [2.5, -0.15], delay: 1, shape: 'ice' },
  lv => ({ magic: { pct: 70 + 10 * lv }, inflict: [{ id: 'freeze', percent: 33 + 5 * lv, seconds: 1.5 * lv }] }), 'Everyone, hold still.');
passive('arcane-focus', 'Arcane Focus', 10, [0, 3], { 'clear-mind': 5 }, 'book', lv => ({ bonus: { matkPct: lv, castPct: lv } }), 'Fewer words, better chosen.');
skill('fire-pillar', 'Fire Pillar', 10, 'ground', 'ground', [0, 4], { needs: { 'fire-wall': 1 }, range: 4, area: 1.5, element: 'fire', sp: 60, cast: [2.7, -0.2], delay: 0.7, shape: 'flame' },
  lv => ({ zone: { trap: true, seconds: 30, limit: 5, magic: { pct: 40 + 5 * lv, n: 3 + lv } } }), 'A candle for somebody careless.');
skill('stone-spires', 'Stone Spires', 5, 'magic', 'ground', [1, 0], { needs: { 'earth-spike': 3 }, range: SPELL, area: 2.5, element: 'earth', sp: [24, 4], cast: [0.5, 0.5], delay: 1, shape: 'ore', colour: '#8a6a3a' },
  lv => ({ magic: { pct: 125, n: lv } }), 'A small mountain range, in a hurry.');
skill('heavens-wrath', 'Heaven\'s Wrath', 10, 'ground', 'ground', [1, 1], { needs: { thunderstorm: 1, 'thunder-orb': 5 }, range: SPELL, area: 4.5, element: 'wind', sp: [56, 4], cast: [8, -0.4], delay: 3, shape: 'bolt' },
  lv => ({ zone: { seconds: 4, every: 1, magic: { pct: 160 + 40 * lv }, inflict: [{ id: 'blind', percent: 4 * lv, seconds: 10 }] } }), 'The whole sky, all at once.');
skill('tidal-orb', 'Tidal Orb', 5, 'magic', 'foe', [1, 2], { needs: { 'ice-bolt': 1, 'thunder-orb': 1 }, range: SPELL, element: 'water', sp: [10, 5], cast: [0.5, 0.3], delay: 0.8, shape: 'wave' },
  lv => ({ magic: { pct: 100 + 15 * lv, n: 1 + lv } }), 'The sea sends its regards.');
skill('meteor-rain', 'Meteor Rain', 10, 'ground', 'ground', [1, 4], { needs: { 'fire-pillar': 2, thunderstorm: 1 }, range: SPELL, area: 4, element: 'fire', sp: [20, 5], cast: [3, 0.3], delay: [2, 0.2], shape: 'flame', colour: '#ff8040' },
  lv => ({ zone: { seconds: 0.7 * (2 + Math.ceil(lv / 2)), every: 0.7, rain: 2.5, magic: { pct: 100, n: 1 + Math.ceil(lv / 2) }, inflict: [{ id: 'stun', percent: 3 * lv, seconds: 4 }] } }), 'Make a wish. Then move.');
skill('mire', 'Mire', 5, 'ground', 'ground', [2, 0], { needs: { 'stone-spires': 1 }, range: SPELL, area: 2.5, sp: [5, 5], delay: 1, shape: 'leaf', colour: '#6a5a3a' },
  lv => ({ bonus: { agi: -10 * lv, dex: -5 * lv, speed: -50 }, zone: { seconds: 5 + 5 * lv, foes: true, limit: 3, buff: 0.5, every: 0.25 } }), 'Solid ground was always a courtesy.');
skill('ice-wall', 'Ice Wall', 10, 'ground', 'ground', [2, 2], { needs: { 'frost-nova': 3 }, range: SPELL, area: 1.5, element: 'water', sp: 20, delay: 0.5, shape: 'ice', colour: '#c0e8ff' },
  lv => ({ zone: { seconds: 5 + 2 * lv, every: 0.1, wall: true, limit: 2 }, say: 'Foes can\'t get through it.' }), 'A door that is only a door.');
skill('blizzard', 'Blizzard', 10, 'ground', 'ground', [3, 2], { needs: { 'frost-lance': 1, 'thunder-orb': 3, 'ice-wall': 1 }, range: SPELL, area: 4.5, element: 'water', sp: [73, 5], cast: [4, 0.3], delay: 4, shape: 'ice' },
  lv => ({ zone: { seconds: 4, every: 0.5, magic: { pct: 50 + 25 * lv }, push: 1, inflict: [{ id: 'freeze', percent: 10, seconds: 6 }] } }), 'It snows here now.');

// ---- Sage -------------------------------------------------------------------------------------------------------
tree = 'sage';
passive('book-lore', 'Book Lore', 10, [0, 0], {}, 'book', lv => ({ when: ['book'], bonus: { atk: 4 * lv, aspd: lv } }), 'Hardcover, for obvious reasons.');
passive('free-cast', 'Free Cast', 10, [0, 1], {}, 'boot', lv => ({ bonus: { freeCast: 30 + 5 * lv, castPct: lv, delayPct: 3 * lv } }), 'Reading while walking, professionally.');
passive('monster-lore', 'Monster Lore', 5, [0, 2], {}, 'eye', lv => ({ bonus: { int: lv, vsRace: { dragon: 5 * lv, formless: 3 * lv } } }), 'Chapter nine: things that breathe fire.');
skill('spell-breaker', 'Spell Breaker', 5, 'debuff', 'foe', [0, 3], { range: SPELL, sp: 10, delay: 0.5, cooldown: 3, shape: 'book', colour: '#a07ad0' },
  lv => ({ act: 'breakSpell', back: 5 * lv, inflict: [{ id: 'silence', percent: 20 + 10 * lv, seconds: 5 }], say: `If the target was casting, the spell fails and you get ${5 * lv} SP.` }), 'You left out a comma.');
const blade = (id, name, col, element, need, words) => skill(id, name, 5, 'buff', 'friend', [1, col],
  { needs: { 'book-lore': 3, [need]: 1 }, range: SPELL, element, sp: 40, cast: 2, delay: 1, group: 'endow', shape: 'sword' },
  lv => ({ buff: 120 * lv, bonus: { weaponEl: element, atkPct: lv } }), words);
blade('flame-blade', 'Flame Blade', 0, 'fire', 'fire-bolt', 'Do not lick it.');
blade('frost-blade', 'Frost Blade', 1, 'water', 'ice-bolt', 'Keeps fish fresh as well.');
blade('gale-blade', 'Gale Blade', 2, 'wind', 'lightning-bolt', 'It hums when it is happy.');
blade('stone-blade', 'Stone Blade', 3, 'earth', 'spirit-dart', 'Duller, and much worse to be hit by.');
passive('hidden-verse', 'Hidden Verse', 10, [2, 0], { 'free-cast': 4 }, 'scroll', lv => ({ bonus: { autocast: { percent: 5 + 2 * lv, lv: Math.ceil(lv / 2), skills: ['fire-bolt', 'ice-bolt', 'lightning-bolt'] } } }), 'A spell folded into every swing.');
const field = (id, name, col, element, need, bonus, words) => skill(id, name, 5, 'ground', 'ground', [2, col],
  { needs: { [need]: 2 }, range: SPELL, area: 3.5, element, sp: [48, -2], cast: 1.5, delay: 1, group: 'field', shape: 'sun' },
  lv => ({ bonus: bonus(lv), zone: { seconds: 60 + 24 * lv, limit: 1, buff: 0.5, every: 0.25 } }), words);
field('ember-ground', 'Ember Ground', 1, 'fire', 'flame-blade', lv => ({ atkPct: 3 * lv, matkPct: 2 * lv }), 'Warm underfoot. Everyone swings harder.');
field('flood-ground', 'Flood Ground', 2, 'water', 'frost-blade', lv => ({ hpPct: 3 * lv, regenPct: 20 * lv }), 'Ankle deep and strangely restful.');
field('gale-ground', 'Gale Ground', 3, 'wind', 'gale-blade', lv => ({ flee: 5 * lv, delayPct: 4 * lv }), 'The wind takes your side.');
skill('dispel', 'Dispel', 5, 'debuff', 'foe', [2, 4], { needs: { 'spell-breaker': 3 }, range: SPELL, sp: 15, cast: 1, delay: 0.5, shape: 'scroll', colour: '#d0d0f0' },
  lv => ({ act: 'dispel', percent: 50 + 10 * lv, say: `${50 + 10 * lv}% chance to strip every good effect from the target.` }), 'Unsaid.');
skill('silent-ground', 'Silent Ground', 5, 'ground', 'ground', [3, 2], { needs: { 'flood-ground': 1, 'gale-ground': 1, 'ember-ground': 1 }, range: SPELL, area: 3, sp: [70, -4], cast: 2, delay: 1, shape: 'shieldglow', colour: '#8080a0' },
  lv => ({ zone: { seconds: 20 + 20 * lv, limit: 1, guard: 'magic' } }), 'No spell has ever heard of this place.');

// ---- Hunter -----------------------------------------------------------------------------------------------------
tree = 'hunter';
passive('beast-lore', 'Beast Lore', 10, [0, 0], {}, 'bone', lv => ({ bonus: { vsRace: { beast: 3 * lv, insect: 3 * lv } } }), 'Every animal has a side it protects.');
const trap = (id, name, at, needs, o, limit, fx, words) => skill(id, name, 5, 'ground', 'ground', at,
  { needs, range: 3, area: 1.2, sp: 12, delay: 0.5, shape: 'gem', ...o }, lv => ({ zone: { trap: true, seconds: 60 + 30 * lv, limit, ...fx(lv) } }), words);
trap('snare-trap', 'Snare Trap', [0, 2], {}, { colour: '#9a7a4a' }, 3, lv => ({ inflict: [{ id: 'root', percent: 100, seconds: 4 + 2 * lv }] }), 'Rope, a bent branch, patience.');
trap('blast-trap', 'Blast Trap', [0, 3], {}, { area: 2, element: 'earth', colour: '#c06030' }, 3, lv => ({ misc: { base: 75 * lv, per: { dex: lv, int: lv }, boost: 'trap' } }), 'Mind the string.');
passive('trap-lore', 'Trap Lore', 5, [0, 4], {}, 'key', lv => ({ bonus: { trap: 8 * lv, hit: lv } }), 'Where would you step?');
skill('falconry', 'Falconry', 1, 'buff', 'self', [1, 0], { needs: { 'beast-lore': 1 }, sp: 5, delay: 0.5, shape: 'wing', colour: '#a87848' },
  () => ({ buff: ALWAYS, toggle: true, zone: { seconds: ALWAYS, follow: true, limit: 1 }, say: 'Once you know Talon Dive, a bow hit has a (1 + LUK / 3)% chance to call it for free.' }), 'A falcon that has decided you are hers.');
skill('marked-prey', 'Marked Prey', 5, 'debuff', 'foe', [1, 1], { needs: { 'beast-lore': 3 }, range: 11, sp: [10, 2], delay: 0.5, shape: 'eye', colour: '#e04040' },
  lv => ({ debuff: { percent: 100, seconds: 10 + 4 * lv }, bonus: { hurtMore: 4 * lv, flee: -4 * lv } }), 'That one.');
trap('frost-trap', 'Frost Trap', [1, 2], { 'snare-trap': 1 }, { area: 2, element: 'water', colour: '#8fd0f0' }, 2, lv => ({ misc: { base: 25 * lv, per: { dex: 0.5 * lv }, boost: 'trap' }, inflict: [{ id: 'freeze', percent: 60 + 8 * lv, seconds: 4 + lv }] }), 'Step here for winter.');
trap('sleep-trap', 'Sleep Trap', [1, 3], { 'snare-trap': 1 }, { area: 2.5, colour: '#b090d0' }, 2, lv => ({ inflict: [{ id: 'sleep', percent: 50 + 10 * lv, seconds: 8 + 2 * lv }] }), 'Smells of lavender. That is the last thing they notice.');
skill('talon-dive', 'Talon Dive', 5, 'attack', 'foe', [2, 0], { needs: { falconry: 1 }, range: 10, area: 1.5, sp: [7, 3], cast: 0.8, delay: 1, shape: 'wing' },
  lv => ({ falcon: true, misc: { base: 60, per: { dex: 0.3, int: 0.5 }, n: lv, boost: 'falcon' }, say: 'Needs the falcon.' }), 'She folds her wings and the sky gets shorter.');
skill('arrow-rain', 'Arrow Rain', 10, 'ground', 'ground', [2, 1], { needs: { 'arrow-shower': 5, 'marked-prey': 1 }, weapons: ['bow'], area: 3, sp: [25, 3], cast: 1, delay: 1.5, cooldown: 6, shape: 'arrow', colour: '#90b0d0' },
  lv => ({ zone: { seconds: 4, every: 0.5, hit: { pct: 40 + 7 * lv } } }), 'Keep shooting until the cloud is empty.');
trap('ember-trap', 'Ember Trap', [2, 3], { 'blast-trap': 3, 'frost-trap': 1 }, { area: 3, element: 'fire', sp: 18, colour: '#ff7030' }, 1, lv => ({ misc: { base: 100 * lv, per: { dex: 1.5 * lv, int: lv }, boost: 'trap' }, inflict: [{ id: 'burn', percent: 70, seconds: 6, power: 15 * lv }] }), 'The large one. Light it from far away.');
passive('iron-talons', 'Iron Talons', 10, [3, 0], { 'talon-dive': 1 }, 'wing', lv => ({ bonus: { falcon: 6 * lv } }), 'She sharpens them on your roof.');

// ---- Bard -------------------------------------------------------------------------------------------------------
tree = 'bard';
passive('music-lessons', 'Music Lessons', 10, [0, 0], {}, 'instrument', lv => ({ when: ['instrument'], bonus: { atk: 4 * lv, aspd: lv } }), 'Scales first. Always scales.');
const song = (id, name, max, at, needs, colour, bonus, words) => skill(id, name, max, 'buff', 'self', at,
  { needs, weapons: ['instrument'], area: 14, sp: [20, 3], delay: 1, group: 'song', shape: 'music', colour }, lv => ({ party: true, buff: 60, bonus: bonus(lv) }), words);
song('war-drum', 'War Drum', 10, [0, 1], {}, '#d05040', lv => ({ atkPct: 2 * lv, hit: 2 * lv }), 'You feel it in the ribs.');
song('hearthsong', 'Hearthsong', 10, [0, 2], {}, '#e8b060', lv => ({ hpPct: 5 + lv, regenPct: 20 * lv }), 'The one everyone\'s grandmother knew.');
skill('terrible-joke', 'Terrible Joke', 5, 'debuff', 'self', [0, 3], { area: 6, sp: [10, 2], delay: 2, cooldown: 6, shape: 'ice' },
  lv => ({ inflict: [{ id: 'freeze', percent: 15 + 8 * lv, seconds: 6 }] }), 'So a troll walks into an inn. The room goes cold.');
skill('chord-strike', 'Chord Strike', 5, 'attack', 'foe', [1, 0], { needs: { 'music-lessons': 3 }, weapons: ['instrument'], range: 9, sp: [2, 2], cast: 0.5, delay: 0.5, shape: 'music', colour: '#f0f0a0' },
  lv => ({ hit: { pct: 125 + 25 * lv } }), 'A single note with an edge on it.');
song('march-of-morning', 'March of Morning', 10, [1, 1], { 'war-drum': 3 }, '#f0a0b0', lv => ({ aspd: 5 + lv, speed: lv }), 'Impossible to walk slowly to.');
song('whistlers-air', 'Whistler\'s Air', 10, [1, 2], { hearthsong: 3 }, '#a0e0c0', lv => ({ flee: 5 + 2 * lv, dodge: lv }), 'Light enough to step between raindrops.');
passive('encore', 'Encore', 5, [1, 3], { 'music-lessons': 5 }, 'music', lv => ({ bonus: { songPct: 20 * lv, spRegen: 3 * lv } }), 'They asked for one more.');
skill('serenade', 'Serenade', 5, 'buff', 'friend', [1, 4], { needs: { hearthsong: 2 }, weapons: ['instrument'], range: 5, sp: [15, 2], cast: 1.5, delay: 1, shape: 'heart', colour: '#f08090' },
  lv => ({ cheer: lv, buff: 60 + 60 * lv, bonus: { luk: 3 * lv, spRegen: 2 * lv }, say: 'Also lifts their mood.' }), 'Played for one person, and they know it.');
skill('discord', 'Discord', 5, 'magic', 'self', [2, 0], { needs: { 'chord-strike': 1 }, weapons: ['instrument'], area: 3.5, sp: [15, 3], delay: 1, cooldown: 3, shape: 'music', colour: '#8050a0' },
  lv => ({ misc: { base: 30 + 30 * lv, per: { int: lv, dex: lv } } }), 'Every wrong note at once.');
song('verse-of-haste', 'Verse of Haste', 10, [2, 1], { 'march-of-morning': 3, encore: 1 }, '#90b0f0', lv => ({ castPct: 3 * lv, delayPct: 4 * lv }), 'Wizards tap their feet to this one.');
song('stone-hymn', 'Stone Hymn', 10, [2, 2], { 'whistlers-air': 3 }, '#b0a080', lv => ({ def: lv, softDef: 2 * lv, mdef: lv }), 'Slow, low, and very hard to move.');
skill('lullaby', 'Lullaby', 5, 'debuff', 'self', [2, 3], { needs: { hearthsong: 5, encore: 1 }, weapons: ['instrument'], area: 5, sp: 20, cast: 1, delay: 1.5, cooldown: 6, shape: 'moon' },
  lv => ({ inflict: [{ id: 'sleep', percent: 25 + 8 * lv, seconds: 6 + 2 * lv }] }), 'Nobody has heard the last verse.');

// ---- Priest -----------------------------------------------------------------------------------------------------
tree = 'priest';
passive('mace-mastery', 'Mace Mastery', 10, [0, 0], {}, 'mace', lv => ({ when: ['mace', 'book'], bonus: { atk: 4 * lv } }), 'Blunt, but well meant.');
skill('laying-of-arms', 'Laying of Arms', 5, 'buff', 'friend', [0, 1], { range: SPELL, sp: [10, 3], delay: 1, element: 'holy', shape: 'sword' },
  lv => ({ buff: 90, bonus: { atk: 6 * lv } }), 'A blessing for the sharp end.');
skill('mend-spirit', 'Mend Spirit', 1, 'heal', 'friend', [0, 2], { range: SPELL, sp: 10, delay: 1, shape: 'herb', colour: '#c0e0ff' },
  () => ({ cure: ['freeze', 'stun', 'sleep', 'curse', 'root'] }), 'Up you get.');
skill('deep-breath', 'Deep Breath', 5, 'buff', 'self', [0, 3], { area: 14, sp: 40, cast: 1.5, delay: 1.5, shape: 'wind', colour: '#b0d0f0' },
  lv => ({ party: true, buff: 30 + 18 * lv, bonus: { spRegenPct: 100 } }), 'In. Out. Better.');
skill('hush', 'Hush', 10, 'debuff', 'foe', [0, 4], { range: SPELL, sp: [23, -1], cast: 0.8, delay: 1, shape: 'hand', colour: '#9090b0' },
  lv => ({ inflict: [{ id: 'silence', percent: 45 + 5 * lv, seconds: 10 + 2 * lv }] }), 'One finger to the lips.');
skill('turn-undead', 'Turn Undead', 10, 'magic', 'foe', [1, 0], { needs: { 'holy-light': 1, 'demon-bane': 3 }, range: 6, element: 'holy', sp: 20, cast: 1, delay: 2, shape: 'skull', colour: '#fff0b0' },
  lv => ({ undead: true, act: 'banish', percent: 5 + 3 * lv, magic: { pct: 100 + 20 * lv }, say: `${5 + 3 * lv}% chance to send it to rest at once, unless it is a boss.` }), 'You are allowed to stop now.');
skill('holy-oil', 'Holy Oil', 5, 'buff', 'friend', [1, 1], { needs: { 'laying-of-arms': 2 }, range: SPELL, sp: [14, 4], cast: 1, delay: 1, element: 'holy', group: 'endow', shape: 'drink' },
  lv => ({ buff: 60 + 30 * lv, bonus: { weaponEl: 'holy' } }), 'Wipe it on. Mean it.');
skill('resurrection', 'Resurrection', 4, 'heal', 'friend', [1, 2], { needs: { 'mend-spirit': 1 }, range: SPELL, sp: 60, cast: [6, -1], delay: 2, element: 'holy', shape: 'feather' },
  lv => ({ revive: [10, 30, 50, 80][lv - 1] }), 'Not yet. Come back.');
skill('gloria', 'Gloria', 5, 'buff', 'self', [1, 3], { needs: { 'deep-breath': 3 }, area: 14, sp: 20, delay: 2, element: 'holy', shape: 'star' },
  lv => ({ party: true, buff: 20 + 10 * lv, bonus: { luk: 10 + 4 * lv } }), 'For a moment, everything goes right.');
skill('shared-prayer', 'Shared Prayer', 3, 'buff', 'friend', [1, 4], { needs: { 'laying-of-arms': 2 }, range: SPELL, sp: 8, delay: 1, element: 'holy', shape: 'book' },
  lv => ({ others: true, buff: 20 + 10 * lv, bonus: { castPct: 15 * lv } }), 'Two voices, half the time.');
skill('rite-of-light', 'Rite of Light', 10, 'ground', 'ground', [2, 0], { needs: { 'turn-undead': 3, sanctuary: 1 }, range: SPELL, area: 3.5, element: 'holy', sp: [38, 2], cast: [6, -0.2], delay: 3, shape: 'sun' },
  lv => ({ zone: { seconds: 0.5 * (3 + lv), every: 0.5, vs: ['undead', 'demon'], magic: { pct: 130 } } }), 'The long version, with all the names.');
skill('aegis', 'Aegis', 10, 'buff', 'friend', [2, 2], { needs: { 'prayer-shield': 2, blessing: 1 }, range: SPELL, sp: [20, 2], cast: 1.5, delay: 1.5, cooldown: 10, element: 'holy', shape: 'shieldglow' },
  lv => ({ aegis: 10 + 2 * lv, buff: 120 }), 'A second skin made of light.');
skill('sentence', 'Sentence', 1, 'debuff', 'foe', [2, 4], { needs: { hush: 5 }, range: SPELL, sp: 10, delay: 2, element: 'holy', shape: 'scroll' },
  () => ({ sentence: true, debuff: { percent: 100, seconds: 30 }, bonus: {} }), 'Let it be so.');
skill('sanctuary', 'Sanctuary', 10, 'ground', 'ground', [1, 5], { needs: { heal: 1, 'mend-spirit': 1 }, range: SPELL, area: 2.5, element: 'holy', sp: [12, 3], cast: 3, delay: 1.5, shape: 'heart', colour: '#ffe0a0' },
  lv => ({ zone: { seconds: 6 + 2 * lv, every: 1, limit: 1, heal: { base: 50 * lv }, vs: ['undead', 'demon'], magic: { pct: 50 + 5 * lv } } }), 'This patch of ground is kind.');

// ---- Monk -------------------------------------------------------------------------------------------------------
tree = 'monk';
passive('iron-fists', 'Iron Fists', 10, [0, 0], {}, 'knuckle', lv => ({ when: ['knuckle', 'fist'], bonus: { atk: 5 * lv } }), 'Ten thousand punches at the same post.');
skill('call-spirits', 'Call Spirits', 5, 'buff', 'self', [0, 1], { needs: { 'iron-fists': 1 }, sp: [5, 2], cast: 1, delay: 0.3, shape: 'sun', colour: '#a0e0ff' },
  lv => ({ gather: lv, buff: 600 }), 'Small lights that like the company.');
passive('light-feet', 'Light Feet', 10, [0, 2], {}, 'boot', lv => ({ bonus: { flee: 2 * lv, dodge: 0.3 * lv } }), 'Bend like the reed, then hit like the bank.');
passive('triple-blow', 'Triple Blow', 10, [1, 0], { 'iron-fists': 2 }, 'fist', lv => ({ when: ['knuckle', 'fist', 'mace', 'staff'], bonus: { triple: { percent: 30 - lv, pct: 120 + 20 * lv } } }), 'Left, right, left. It opens the way for Chain Blows.');
skill('absorb-spirits', 'Absorb Spirits', 1, 'heal', 'self', [1, 1], { needs: { 'call-spirits': 5 }, delay: 0.5, shape: 'sun', colour: '#80a0ff' },
  () => ({ act: 'absorb', each: 10, say: 'Turns every spirit light into 10 SP.' }), 'Breathe them back in.');
skill('blink-step', 'Blink Step', 1, 'summon', 'ground', [1, 2], { needs: { 'call-spirits': 3, 'light-feet': 3 }, range: 10, sp: 10, delay: 0.3, shape: 'wind', colour: '#a0e0ff' },
  () => ({ spheres: 1, act: 'blink', say: 'Moves you there at once, as far as the way is open.' }), 'Between one heartbeat and the next.');
skill('chain-blows', 'Chain Blows', 5, 'attack', 'foe', [2, 0], { needs: { 'triple-blow': 5 }, range: 2.5, sp: [8, 1], delay: 0.3, shape: 'fist' },
  lv => ({ combo: 'combo-1', opens: 'combo-2', hit: { pct: 150 + 50 * lv } }), 'Four more while it is still surprised.');
skill('spirit-shot', 'Spirit Shot', 5, 'attack', 'foe', [2, 1], { needs: { 'call-spirits': 5 }, range: 9, sp: 10, cast: 0.8, delay: 0.7, shape: 'star', colour: '#a0e0ff' },
  lv => ({ spheresUpTo: lv, hit: { pct: 200 + 16 * lv, perSphere: true }, say: lv > 1 ? `Throws up to ${lv} lights at once.` : 'Throws one light.' }), 'Flick. Flick. Flick.');
skill('open-palm', 'Open Palm', 5, 'attack', 'foe', [2, 2], { needs: { 'call-spirits': 5 }, range: 2, sp: [9, 1], cast: 0.8, delay: 0.7, shape: 'hand' },
  lv => ({ spheres: 1, hit: { pct: 100 + 60 * lv, noDef: true, sure: true } }), 'The armour is fine. What is inside is not.');
skill('closing-blow', 'Closing Blow', 5, 'attack', 'foe', [3, 0], { needs: { 'chain-blows': 3 }, range: 2.5, area: 1.5, sp: [10, 1], delay: 0.7, shape: 'fist', colour: '#f0a040' },
  lv => ({ combo: 'combo-2', spheres: 1, hit: { pct: 240 + 60 * lv }, push: 2 }), 'And stay down.');
skill('fury', 'Fury', 5, 'buff', 'self', [3, 1], { needs: { 'absorb-spirits': 1 }, sp: 15, delay: 0.5, shape: 'flame', colour: '#ffb040' },
  lv => ({ spheres: 5, buff: 180, bonus: { crit: 8 + 2 * lv, atkPct: 2 * lv } }), 'Let all of it burn at once.');
skill('iron-body', 'Iron Body', 5, 'buff', 'self', [3, 2], { needs: { 'open-palm': 3 }, sp: 80, cast: 2, delay: 1, shape: 'armour', colour: '#9098a8' },
  lv => ({ spheres: 5, buff: 30 * lv, bonus: { cut: 50 + 5 * lv, speed: -25, aspd: -25, steady: true } }), 'Statues don\'t bleed.');
skill('heaven-fist', 'Heaven Fist', 5, 'attack', 'foe', [4, 1], { needs: { fury: 3, 'closing-blow': 1 }, range: 2, sp: 1, cast: [3.5, -0.5], delay: 3, cooldown: 10, shape: 'fist', colour: '#ffe070' },
  lv => ({ with: 'fury', spheres: 5, spendAll: true, hit: { pct: 400 + 100 * lv, perSp: 2, sure: true, noDef: true, flat: 150 * lv }, say: 'Ends Fury.' }), 'Everything you have, in one place, once.');

// ---- Assassin ---------------------------------------------------------------------------------------------------
tree = 'assassin';
passive('katar-mastery', 'Katar Mastery', 10, [0, 0], {}, 'katar', lv => ({ when: ['katar'], bonus: { atk: 4 * lv } }), 'Punching, but with consequences.');
passive('dual-blades', 'Dual Blades', 5, [0, 1], {}, 'dagger', lv => ({ when: ['dagger', 'sword'], bonus: { offhand: 30 + 10 * lv } }), 'Why should one hand have all the fun?');
skill('venom-edge', 'Venom Edge', 10, 'buff', 'self', [0, 2], { needs: { envenom: 1 }, sp: [18, 1], delay: 0.5, element: 'poison', group: 'endow', shape: 'poison' },
  lv => ({ buff: 60 + 15 * lv, bonus: { weaponEl: 'poison', effectOnHit: { id: 'poison', percent: 4 + 2 * lv, seconds: 12 } } }), 'Label the bottle.');
skill('knife-throw', 'Knife Throw', 5, 'attack', 'foe', [0, 3], { range: 8, sp: [6, 1], delay: 0.6, shape: 'dagger', colour: '#b0b8c8' },
  lv => ({ hit: { pct: 100 + 20 * lv, acc: 4 * lv } }), 'You have more.');
skill('cloak', 'Cloak', 10, 'toggle', 'self', [0, 4], { needs: { conceal: 2 }, sp: 15, delay: 0.5, shape: 'cloak', colour: '#4a4060' },
  lv => ({ buff: ALWAYS, unseen: true, drain: 1.1 - 0.1 * lv, bonus: { speed: -33 + 3 * lv } }), 'Walk where the light isn\'t.');
skill('eight-cuts', 'Eight Cuts', 10, 'attack', 'foe', [1, 0], { needs: { 'katar-mastery': 4 }, weapons: ['katar'], sp: [12, 1.4], delay: 1.2, shape: 'katar', colour: '#e05070' },
  lv => ({ hit: { pct: 50 + 7 * lv, n: 8 }, inflict: [{ id: 'stun', percent: 10 + 2 * lv, seconds: 4 }] }), 'Count them later.');
passive('killers-eye', 'Killer\'s Eye', 10, [1, 1], { 'dual-blades': 1 }, 'eye', lv => ({ bonus: { crit: lv, critDmg: 2 * lv } }), 'There. That spot.');
skill('venom-cloud', 'Venom Cloud', 10, 'ground', 'ground', [1, 2], { needs: { 'venom-edge': 5 }, range: 3, area: 2, element: 'poison', sp: 20, delay: 1, shape: 'poison' },
  lv => ({ zone: { seconds: 5 + 3 * lv, every: 1, limit: 2, misc: { base: 5 * lv }, inflict: [{ id: 'poison', percent: 50, seconds: 12 }] } }), 'Hold your breath. They won\'t.');
skill('shadow-step', 'Shadow Step', 5, 'attack', 'foe', [1, 4], { needs: { cloak: 2 }, range: 7, sp: [14, 1], delay: 0.8, cooldown: 6, shape: 'boot', colour: '#4a4060' },
  lv => ({ act: 'behind', hit: { pct: 120 + 20 * lv, crit: true }, say: 'Puts you behind the target first.' }), 'It looks left. You are on the right.');
skill('burst-venom', 'Burst Venom', 10, 'attack', 'foe', [2, 2], { needs: { 'venom-cloud': 5 }, range: 4, area: 1.5, element: 'poison', sp: 30, cast: 0.3, delay: 1, shape: 'poison', colour: '#b060e0' },
  lv => ({ poisoned: true, hit: { pct: 300 + 40 * lv, sure: true }, say: 'Uses up the poison.' }), 'All of it, at the same time.');
skill('smoke-bomb', 'Smoke Bomb', 3, 'debuff', 'self', [2, 3], { needs: { 'knife-throw': 1, cloak: 1 }, area: 4, sp: 20, delay: 0.5, cooldown: 20, shape: 'wind', colour: '#808080' },
  lv => ({ act: 'vanish', inflict: [{ id: 'blind', percent: 40 + 20 * lv, seconds: 8 }], say: 'Monsters nearby lose track of you.' }), 'Exit, stage anywhere.');
skill('shadow-reach', 'Shadow Reach', 5, 'attack', 'foe', [2, 4], { needs: { cloak: 2, 'eight-cuts': 5 }, range: 6, area: 1.5, sp: 5, delay: 0.5, shape: 'katar', colour: '#4a4060' },
  lv => ({ hidden: true, stays: true, hit: { pct: 100 + 20 * lv }, say: 'You stay hidden.' }), 'Something under the floor has your ankle.');

// ---- Rogue ------------------------------------------------------------------------------------------------------
tree = 'rogue';
passive('blade-tricks', 'Blade Tricks', 10, [0, 0], {}, 'dagger', lv => ({ when: ['dagger', 'sword', 'bow'], bonus: { atk: 3 * lv, aspd: lv } }), 'Mostly showing off. Mostly.');
passive('snatch', 'Snatch', 10, [0, 1], { steal: 5 }, 'hand', lv => ({ bonus: { snatch: 5 + 1.5 * lv } }), 'Hands do what hands do.');
passive('creep', 'Creep', 5, [0, 2], { conceal: 1 }, 'boot', lv => ({ bonus: { creep: 25 + 10 * lv } }), 'Slowly, and never on the third board.');
skill('low-blow', 'Low Blow', 5, 'attack', 'foe', [0, 3], { range: 1.8, sp: [10, 1], delay: 0.8, cooldown: 4, shape: 'boot' },
  lv => ({ hit: { pct: 120 + 10 * lv }, inflict: [{ id: 'stun', percent: 20 + 10 * lv, seconds: 3 }] }), 'Yes, there.');
skill('mug', 'Mug', 10, 'debuff', 'foe', [1, 1], { needs: { snatch: 4 }, range: 1.8, sp: 12, delay: 0.8, shape: 'coin' },
  lv => ({ act: 'mug', percent: 20 + 6 * lv, coins2: 6 * lv, say: `${20 + 6 * lv}% chance to take coins: ${6 * lv}, plus twice the monster's level. Works once on each.` }), 'Why does a boar even have a wallet?');
skill('backstab', 'Backstab', 10, 'attack', 'foe', [1, 0], { needs: { 'blade-tricks': 2 }, weapons: ['dagger', 'sword', 'bow'], range: 2, sp: 16, delay: 0.7, shape: 'dagger', colour: '#d04050' },
  lv => ({ behind: true, hit: { pct: 300 + 40 * lv, sure: true } }), 'Nothing personal. Nothing polite, either.');
skill('ambush', 'Ambush', 5, 'attack', 'self', [1, 2], { needs: { creep: 2 }, area: 2.5, sp: [15, 3], delay: 1, shape: 'star', colour: '#604030' },
  lv => ({ hidden: true, hit: { pct: 150 + 40 * lv }, inflict: [{ id: 'stun', percent: 10 + 3 * lv, seconds: 4 }, { id: 'blind', percent: 10 + 3 * lv, seconds: 10 }] }), 'Surprise is worth two friends.');
skill('caltrops', 'Caltrops', 5, 'ground', 'ground', [1, 3], { needs: { 'low-blow': 2 }, range: 4, area: 1.8, sp: 14, delay: 0.7, shape: 'star', colour: '#909090' },
  lv => ({ zone: { seconds: 8 + 2 * lv, every: 1, limit: 2, inflict: [{ id: 'slow', percent: 100, seconds: 2, power: 40 }, { id: 'bleed', percent: 60, seconds: 6, power: 5 * lv }] } }), 'Mind your feet.');
passive('sweet-talk', 'Sweet Talk', 5, [2, 1], { mug: 3 }, 'coin', lv => ({ bonus: { discount: 5 + 4 * lv } }), 'The smile does most of the haggling.');
const strip = (id, name, col, needs, bonus, words) => skill(id, name, 5, 'debuff', 'foe', [2, col], { needs, range: 2, sp: [15, 2], delay: 1, shape: 'armour' },
  lv => ({ debuff: { percent: 40 + 10 * lv, seconds: 30 + 6 * lv }, bonus: bonus(lv) }), words);
strip('crack-armour', 'Crack Armour', 0, { backstab: 2 }, lv => ({ defPct: -15 - 5 * lv }), 'Every shell has a seam.');
strip('disarm', 'Disarm', 2, { 'crack-armour': 2 }, lv => ({ atkPct: -10 - 4 * lv }), 'Claws count.');
skill('loaded-dice', 'Loaded Dice', 10, 'attack', 'foe', [3, 0], { needs: { 'crack-armour': 1, 'low-blow': 3 }, sp: 18, delay: 0.8, cooldown: 3, shape: 'gem', colour: '#f0f0f0' },
  lv => ({ hit: { pct: 100, max: 200 + 70 * lv } }), 'You feel lucky. You should; you made them.');

// ---- Blacksmith -------------------------------------------------------------------------------------------------
tree = 'blacksmith';
passive('tight-grip', 'Tight Grip', 5, [0, 0], {}, 'fist', lv => ({ bonus: { str: lv, hit: 2 * lv } }), 'Handshakes are a problem.');
passive('forge-hide', 'Forge Hide', 5, [0, 1], {}, 'flame', lv => ({ bonus: { resist: { fire: 6 * lv, neutral: lv } } }), 'You stopped noticing sparks years ago.');
passive('weaponry', 'Weaponry', 10, [0, 2], {}, 'sword', lv => ({ bonus: { atk: 3 * lv, hit: 2 * lv } }), 'You know what every edge wants.');
skill('hammer-fall', 'Hammer Fall', 5, 'attack', 'self', [0, 3], { area: 2.5, weapons: ['axe', 'mace'], sp: 10, delay: 1, cooldown: 3, shape: 'mace' },
  lv => ({ hit: { pct: 100 + 10 * lv }, inflict: [{ id: 'stun', percent: 20 + 10 * lv, seconds: 4 }] }), 'The floor passes the message on.');
passive('master-smith', 'Master Smith', 5, [1, 0], { 'tight-grip': 2 }, 'mace', lv => ({ bonus: { refine: 3 * lv } }), 'The metal tells you when to stop.');
skill('molten-blow', 'Molten Blow', 10, 'attack', 'foe', [1, 1], { needs: { 'forge-hide': 2 }, element: 'fire', sp: [10, 1], shape: 'flame' },
  lv => ({ hit: { pct: 130 + 25 * lv }, inflict: [{ id: 'burn', percent: 30 + 4 * lv, seconds: 5, power: 8 * lv }] }), 'Straight from the coals.');
skill('true-weight', 'True Weight', 5, 'buff', 'self', [1, 2], { needs: { weaponry: 2 }, area: 14, sp: [20, -2], delay: 1, shape: 'axe' },
  lv => ({ party: true, buff: 30 + 30 * lv, bonus: { noSize: true, hit: 2 * lv } }), 'The right swing for every size of problem.');
skill('forge-rush', 'Forge Rush', 5, 'buff', 'self', [1, 3], { needs: { 'hammer-fall': 2 }, area: 14, sp: [17, 3], delay: 1, shape: 'mace', colour: '#f08030' },
  lv => ({ party: true, buff: 30 + 30 * lv, bonus: { aspd: 15 + 2 * lv } }), 'Strike, turn, strike. Faster.');
skill('anvil-drop', 'Anvil Drop', 5, 'attack', 'foe', [2, 1], { needs: { 'molten-blow': 3, 'hammer-fall': 3 }, weapons: ['axe', 'mace'], sp: [20, 2], cast: 1.2, delay: 1, cooldown: 4, shape: 'ore', colour: '#707888' },
  lv => ({ hit: { pct: 300 + 60 * lv, acc: 10 * lv } }), 'Slow. Worth it.');
skill('full-measure', 'Full Measure', 1, 'toggle', 'self', [2, 2], { needs: { 'true-weight': 2 }, sp: 10, delay: 0.5, shape: 'sun', colour: '#f0a030' },
  () => ({ buff: ALWAYS, drain: 1, bonus: { maxRoll: true } }), 'Nothing held back.');
skill('overswing', 'Overswing', 5, 'buff', 'self', [2, 3], { needs: { 'forge-rush': 3 }, area: 14, sp: [20, -2], delay: 1, shape: 'axe', colour: '#e04030' },
  lv => ({ party: true, buff: 30 + 30 * lv, bonus: { atkPct: 5 * lv } }), 'Break the handle if you must.');

// ---- Alchemist --------------------------------------------------------------------------------------------------
tree = 'alchemist';
passive('potion-lore', 'Potion Lore', 10, [0, 0], {}, 'potion', lv => ({ bonus: { potion: 5 * lv } }), 'Shake it. No, the other way.');
skill('acid-flask', 'Acid Flask', 5, 'attack', 'foe', [0, 1], { range: 9, sp: 15, cast: 0.6, delay: 0.7, shape: 'potion', colour: '#a0e040' },
  lv => ({ hit: { pct: 150 + 50 * lv, noDef: true, thrown: true }, inflict: [{ id: 'bleed', percent: 10 * lv, seconds: 6, power: 6 * lv }] }), 'Armour is only a delay.');
skill('fire-flask', 'Fire Flask', 5, 'ground', 'ground', [0, 2], { range: 9, area: 1.8, element: 'fire', sp: 18, cast: 0.6, delay: 0.7, shape: 'potion', colour: '#ff7030' },
  lv => ({ zone: { seconds: 6 + 2 * lv, every: 1, limit: 3, hit: { pct: 60 + 12 * lv, sure: true, thrown: true } } }), 'Bottled in a well-aired room.');
passive('plant-lore', 'Plant Lore', 5, [0, 3], {}, 'plant', lv => ({ bonus: { plant: 15 * lv } }), 'Talk to them. They grow teeth.');
skill('stimulant', 'Stimulant', 5, 'buff', 'friend', [0, 4], { range: 5, sp: 15, delay: 0.7, shape: 'drink', colour: '#f0e040' },
  lv => ({ buff: 120, bonus: { aspd: 5 + 3 * lv, speed: 3 * lv } }), 'Tastes of lightning and regret.');
skill('potion-pitch', 'Potion Pitch', 5, 'heal', 'friend', [1, 0], { needs: { 'potion-lore': 3 }, range: 9, sp: 10, delay: 0.6, shape: 'potion', colour: '#e05050' },
  lv => ({ heal: { base: 100 * lv, per: { vit: 2 * lv, int: 2 * lv }, boost: 'potion' } }), 'Open wide.');
skill('frost-flask', 'Frost Flask', 5, 'debuff', 'foe', [1, 1], { needs: { 'acid-flask': 2 }, range: 9, area: 1.8, element: 'water', sp: 20, cast: 0.6, delay: 1, cooldown: 4, shape: 'potion', colour: '#80d0ff' },
  lv => ({ magic: { pct: 60 + 10 * lv }, inflict: [{ id: 'freeze', percent: 30 + 8 * lv, seconds: 5 }] }), 'Store upright. Throw sideways.');
const plant = (id, name, col, need, shape, colour, element, fx, words) => skill(id, name, 5, 'summon', 'ground', [1, col],
  { needs: { 'plant-lore': need }, range: 4, area: 3.5, element, sp: 20, cast: 0.8, delay: 0.5, shape, colour }, fx, words);
plant('thornvine', 'Thornvine', 2, 1, 'plant', '#60a040', 'earth', lv => ({ zone: { seconds: 20 + 4 * lv, every: 1, single: true, limit: 2, misc: { base: 20 * lv, per: { int: 0.5 * lv, dex: 0.3 * lv }, boost: 'plant' } } }), 'It bites strangers.');
plant('moonlily', 'Moonlily', 3, 1, 'flower', '#e0e0ff', 'holy', lv => ({ zone: { seconds: 20 + 4 * lv, every: 2, limit: 1, heal: { base: 25 * lv, per: { int: 0.5 * lv }, boost: 'plant' } } }), 'Opens at night, or for friends.');
plant('bomb-sprout', 'Bomb Sprout', 4, 2, 'seed', '#c04040', 'fire', lv => ({ zone: { trap: true, seconds: 60, limit: 3, misc: { base: 90 * lv, per: { int: 1.5 * lv }, boost: 'plant' }, push: 2 } }), 'Do not water.');
skill('spirit-pitch', 'Spirit Pitch', 5, 'heal', 'friend', [2, 0], { needs: { 'potion-pitch': 2 }, range: 9, sp: 20, delay: 1, shape: 'potion', colour: '#5080e0' },
  lv => ({ others: true, sp: { base: 10 * lv, per: { int: 0.1 * lv }, boost: 'potion' } }), 'The blue one is for the wizards.');
skill('resin-coat', 'Resin Coat', 5, 'buff', 'friend', [2, 1], { needs: { 'frost-flask': 1 }, range: 5, sp: 25, cast: 0.8, delay: 0.7, shape: 'shieldglow', colour: '#d0a040' },
  lv => ({ buff: 60 + 60 * lv, bonus: { def: 2 * lv, resist: { water: 4 * lv, fire: 4 * lv, poison: 4 * lv } } }), 'Sticky for an hour, useful for a day.');
skill('great-reaction', 'Great Reaction', 10, 'magic', 'foe', [2, 2], { needs: { 'acid-flask': 5, 'fire-flask': 5 }, range: 9, sp: [25, 2], cast: 1.2, delay: 1.5, cooldown: 3, shape: 'flame', colour: '#c0ff40' },
  lv => ({ misc: { base: 20, per: { int: 0.8, str: 0.5, foeVit: 1 }, n: lv } }), 'Never mix these two. Stand back while mixing these two.');

// ---- Monsters ---------------------------------------------------------------------------------------------------
tree = 'monster';
const mob = (id, name, type, target, o, fx, words) => skill(id, name, 10, type, target, [0, 0], { delay: 1, cooldown: [8, -0.3], ...o }, fx, words);
mob('mob-bite', 'Savage Bite', 'attack', 'foe', { shape: 'bone' }, lv => ({ hit: { pct: 120 + 15 * lv }, inflict: [{ id: 'bleed', percent: 10 + 4 * lv, seconds: 6, power: 3 * lv }] }), 'Teeth first.');
mob('mob-poison', 'Venom Spit', 'attack', 'foe', { range: 4, element: 'poison', shape: 'poison' }, lv => ({ hit: { pct: 100 + 5 * lv, thrown: true }, inflict: [{ id: 'poison', percent: 20 + 6 * lv, seconds: 10 }] }), 'Green, and it hisses.');
mob('mob-stun', 'Skull Knock', 'attack', 'foe', { shape: 'fist' }, lv => ({ hit: { pct: 110 + 9 * lv }, inflict: [{ id: 'stun', percent: 15 + 4 * lv, seconds: 2.5 }] }), 'Everything rings.');
mob('mob-fire', 'Flame Breath', 'magic', 'foe', { range: 6, area: 1.5, element: 'fire', cast: 1.2, shape: 'flame' }, lv => ({ magic: { pct: 100 + 15 * lv }, inflict: [{ id: 'burn', percent: 20 + 4 * lv, seconds: 4, power: 4 * lv }] }), 'A deep breath in, then out.');
mob('mob-ice', 'Ice Breath', 'magic', 'foe', { range: 6, element: 'water', cast: 1.2, shape: 'ice' }, lv => ({ magic: { pct: 100 + 12 * lv }, inflict: [{ id: 'freeze', percent: 10 + 4 * lv, seconds: 3 }] }), 'Cold enough to hear.');
mob('mob-bolt', 'Wild Lightning', 'magic', 'foe', { range: 9, element: 'wind', cast: [0.8, 0.1], shape: 'bolt' }, lv => ({ magic: { pct: 60, n: 1 + Math.ceil(lv / 2) } }), 'The hair on your arms knows first.');
mob('mob-quake', 'Ground Slam', 'attack', 'self', { area: 3, element: 'earth', cast: 1, cooldown: 10, shape: 'ore' }, lv => ({ hit: { pct: 130 + 17 * lv }, push: 1, inflict: [{ id: 'stun', percent: 10 + 3 * lv, seconds: 2 }] }), 'Step back when it raises both arms.');
mob('mob-heal', 'Lick Wounds', 'heal', 'friend', { range: 6, cast: 1.5, cooldown: 12, shape: 'heart' }, lv => ({ healPct: 5 + 2 * lv }), 'It looks after its own.');
mob('mob-roar', 'Roar', 'buff', 'self', { area: 6, cooldown: 25, shape: 'music' }, lv => ({ party: true, buff: 20, bonus: { atkPct: 10 + 3 * lv, aspd: 5 + 2 * lv } }), 'The others answer.');
mob('mob-curse', 'Hex', 'debuff', 'foe', { range: 7, element: 'shadow', cast: 1, cooldown: 12, shape: 'skull' }, lv => ({ inflict: [{ id: 'curse', percent: 30 + 6 * lv, seconds: 8 + lv }] }), 'Something sits down on your shoulders.');
