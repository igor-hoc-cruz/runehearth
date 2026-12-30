/**
 * The windows that stay open while the world goes on. Each draws itself from S a few times a second;
 * `v` is what the player has chosen in it (a tab, a search, a selected thing) and lives as long as the game.
 */
import { alive, distance } from '../state.js';
import { CLASSES } from '../data/classes.js';
import { ITEMS } from '../data/items.js';
import { MAPS, PLACES } from '../data/maps.js';
import { MONSTERS } from '../data/monsters.js';
import { PEOPLE, TRAITS } from '../data/people.js';
import { QUESTS } from '../data/quests.js';
import { SKILLS } from '../data/skills.js';
import { TASTES } from '../data/talk.js';
import { canLearn, castTime, derive, equip, expFor, jobExpFor, learnSkill, lineage, nextClasses, raiseStat, setCard, statCost, unequip, useItem } from '../rules/combat.js';
import { LIFE_SKILLS, NEEDS, careerInfo, mood, placeOf, promise, skillXp, wishes } from '../rules/life.js';
import { STAGES, relation } from '../rules/social.js';
import { isWorn, questState } from '../world.js';
import { bar, button, h, picture, row, say, tabs } from './dom.js';
import { glyph } from './glyphs.js';
import { goalText, needTone, trackedQuests } from './hud.js';
import { DOTS, drawMap } from './maps.js';
import { KINDS, SLOTS, STATS, cap, compare, comparison, goodsName, homesOf, itemIcon, itemLines, left, monster, portrait, skillIcon } from './words.js';

const dim = (...t) => h('p', { class: 'dim' }, ...t);
const facts = list => h('dl', { class: 'facts' }, list.filter(Boolean).map(([k, v, tip]) => h('div', { key: k, 'data-tip': tip ?? null }, h('dt', null, k), h('dd', null, v))));

/** Ten slots to choose from, for fingers and keys. The mouse can drag instead. */
function slotPicker(ctx, thing) {
  return h('div', { class: 'picker', role: 'group', 'aria-label': 'Put on hotbar' }, h('span', null, 'Hotbar'), ctx.hotbar().map((s, i) => {
    const here = s && s.skill === thing.skill && s.item === thing.item, key = (i + 1) % 10;
    return h('button', { key: i, type: 'button', class: `pick${here ? ' here' : ''}`, 'aria-pressed': String(!!here), 'aria-label': `Slot ${key}${here ? ', here now' : s ? `, holds ${s.skill ? SKILLS[s.skill].name : ITEMS[s.item].name}` : ', empty'}`, onclick: () => ctx.setSlot(i, here ? null : thing) }, s ? (s.skill ? skillIcon(s.skill, 22) : itemIcon(s.item, 22)) : null, h('kbd', null, key));
  }));
}

/* ================================================================ Character */

function character(ctx, v) {
  const S = ctx.game.S, p = S.player, d = derive(S, p), c = CLASSES[p.job], next = nextClasses(p), slot = v.slot ??= 'weapon';
  const extra = s => Math.round(d.stats[s] - p.stats[s]);
  return [
    next.length ? h('div', { class: 'call' }, h('p', null, h('strong', null, 'A new path is open. '), `You have learned what a ${c.name.toLowerCase()} can.`), button('Choose your class', () => ctx.open('classes'), { class: 'main' })) : null,
    h('div', { class: 'sheet' },
      h('div', { class: 'doll' }, portrait(p.look, 104, { mood: 'happy' }), h('strong', null, p.name), h('span', null, `${c.name}, level ${p.lv}`), h('span', { class: 'dim' }, `Job level ${p.jobLv} of ${c.maxJob}`)),
      h('div', { class: 'slots', role: 'group', 'aria-label': 'Equipment' }, Object.entries(SLOTS).map(([id, name]) => {
        const uid = p.equip[id], g = uid && S.gear[uid];
        return h('button', { key: id, type: 'button', class: `gear${slot === id ? ' on' : ''}`, 'aria-pressed': String(slot === id), 'aria-label': `${name}: ${g ? goodsName(S, uid) : 'nothing'}`, onclick: () => { v.slot = id; ctx.refresh(); } }, g ? itemIcon(g.item, 32) : h('span', { class: 'none' }), h('span', null, h('small', null, name), g ? goodsName(S, uid) : 'Nothing'));
      }))),
    worn(ctx, p, slot),
    h('div', { class: 'two' },
      h('section', null, h('h3', null, 'Stats', h('b', { class: `points${p.statPoints ? ' have' : ''}` }, `${p.statPoints} point${p.statPoints === 1 ? '' : 's'}`)),
        Object.entries(STATS).map(([id, [short, name, text]]) => { const cost = statCost(p.stats[id]), off = p.stats[id] >= 99 ? 'Already at its best' : cost > p.statPoints ? `Takes ${cost} points` : null;
          return h('div', { key: id, class: 'stat' }, h('span', { 'data-tip': `${name}. ${text}.` }, short), h('b', null, p.stats[id], extra(id) ? h('small', null, ` ${extra(id) > 0 ? '+' : ''}${extra(id)}`) : null), h('small', { class: 'dim' }, `costs ${cost}`), button(glyph('plus', 18), () => ctx.run(raiseStat(S, p, id), 'point'), { off, class: 'plus', 'aria-label': `Raise ${name} to ${p.stats[id] + 1} for ${cost} points` })); })),
      h('section', null, h('h3', null, 'In a fight'), facts([
        ['Attack', `${d.atk[0]} to ${d.atk[1]}${d.flatAtk ? ` +${Math.round(d.flatAtk)}` : ''}`, 'Strength and the weapon, before armour. The last part ignores armour.'], ['Magic', `${d.matk[0]} to ${d.matk[1]}`, 'Mostly intellect.'], ['Armour', `${Math.round(d.def)}% +${d.softDef}`, 'The percent comes from gear, the rest from vitality.'], ['Magic armour', `${Math.round(d.mdef)}% +${d.softMdef}`],
        ['Hit', d.hit, 'Set against a monster\'s flee.'], ['Flee', d.flee, 'Goes down when three or more are on you.'], ['Critical', `${d.crit.toFixed(1)}%`, 'Critical hits never miss and ignore armour.'], ['Perfect dodge', `${d.dodge.toFixed(1)}%`], ['Attacks', `${(1 / d.delay).toFixed(2)} a second`], ['Reach', `${d.range.toFixed(1)} cells`], ['Speed', `${d.speed.toFixed(1)} cells a second`], ['Weapon carries', cap(d.element || 'neutral')], ['Armour is', cap(d.armour.element)],
      ]))),
  ];
}

/** What is worn in a slot, and everything in the bag that could go there instead. */
function worn(ctx, a, slot) {
  const S = ctx.game.S, uid = a.equip[slot], choices = Object.keys(S.gear).filter(id => ITEMS[S.gear[id].item].slot === slot && !isWorn(S, id));
  return h('section', { class: 'worn' }, h('h3', null, SLOTS[slot]),
    uid ? h('div', { class: 'piece' }, itemIcon(S.gear[uid].item, 40), h('div', null, h('strong', null, goodsName(S, uid)), h('p', null, itemLines(S.gear[uid].item).join('. ')), cardsOf(S, uid)), button('Take off', () => ctx.run(unequip(S, a, slot), 'wear'))) : dim('Nothing here yet.'),
    choices.length ? h('ul', { class: 'choices' }, choices.map(id => [id, compare(S, a, id)]).sort((x, y) => !!x[1].why - !!y[1].why).map(([id, c]) => {
      return h('li', { key: id }, itemIcon(S.gear[id].item, 32), h('div', null, h('strong', null, goodsName(S, id)), comparison(c)), button('Wear', () => ctx.run(equip(S, a, id), 'wear'), { off: c.why ?? null }));
    })) : dim(`No other ${SLOTS[slot].toLowerCase()} in the bag.`));
}
function cardsOf(S, uid) {
  const g = S.gear[uid], n = ITEMS[g.item].slots ?? 0;
  if (!n) return null;
  return h('ul', { class: 'cards' }, Array.from({ length: n }, (_, i) => h('li', { key: i, class: g.cards[i] ? '' : 'free', 'data-tip': g.cards[i] ? itemLines(g.cards[i]).slice(1).join('\n') : null }, g.cards[i] ? ITEMS[g.cards[i]].name : 'Free card slot')));
}

/* ================================================================ Skills */

const CH = 98;
const TYPES = { passive: 'Always on', attack: 'Attack', magic: 'Magic', heal: 'Healing', buff: 'Blessing', debuff: 'Hindrance', ground: 'On the ground', toggle: 'Switch', summon: 'Calling' };

function skills(ctx, v) {
  const S = ctx.game.S, p = S.player, line = lineage(p.job).reverse();
  if (!line.includes(v.job)) { v.job = p.job; v.skill = null; }
  const list = Object.values(SKILLS).filter(k => k.job === v.job), chosen = SKILLS[v.skill]?.job === v.job ? SKILLS[v.skill] : list[0];
  const CW = innerWidth < 480 ? 84 : 92; // four columns fit a phone
  const wide = Math.max(...list.map(k => k.col)) + 1, tall = Math.max(...list.map(k => k.row)) + 1;
  const links = list.flatMap(k => Object.entries(k.needs).filter(([id]) => SKILLS[id].job === v.job).map(([id, lv]) => ({ from: SKILLS[id], to: k, met: (p.skills[id] ?? 0) >= lv })));
  return [
    h('div', { class: 'head' }, tabs(line.map(id => [id, CLASSES[id].name]), v.job, id => { v.job = id; v.skill = null; ctx.refresh(); }, 'Class'), h('b', { class: `points${p.skillPoints ? ' have' : ''}` }, `${p.skillPoints} skill point${p.skillPoints === 1 ? '' : 's'}`)),
    h('div', { class: 'treebox', tabindex: 0, role: 'group', 'aria-label': `${CLASSES[v.job].name} skills` }, h('div', { class: 'tree', style: `width:${wide * CW}px;height:${tall * CH - 8}px` },
      h('svg', { width: wide * CW, height: tall * CH, 'aria-hidden': 'true' }, links.map(l => {
        const x1 = (l.from.col + 0.5) * CW, y1 = l.from.row * CH + 48, x2 = (l.to.col + 0.5) * CW, y2 = l.to.row * CH + 6, side = l.from.row === l.to.row, m = l.to.row * CH - 5;
        return h('path', { key: l.from.id + l.to.id, class: l.met ? 'met' : '', d: side ? `M${x1 + 24 * Math.sign(x2 - x1)} ${y1 - 20}H${x2 - 26 * Math.sign(x2 - x1)}` : `M${x1} ${y1}V${m}H${x2}V${y2}` });
      })),
      list.map(k => {
        const lv = p.skills[k.id] ?? 0, open = !canLearn(p, k.id);
        return h('button', { key: k.id, type: 'button', style: `width:${CW}px;left:${k.col * CW}px;top:${k.row * CH + 6}px`, class: `skill${lv ? ' known' : ''}${open ? ' open' : ''}${k === chosen ? ' on' : ''}`, 'aria-pressed': String(k === chosen), 'aria-label': `${k.name}, level ${lv} of ${k.max}${open ? ', can be learned' : ''}`, 'data-drag': lv && k.type !== 'passive' ? JSON.stringify({ skill: k.id }) : null, onclick: () => { v.skill = k.id; ctx.refresh(); } },
          h('span', { class: 'art' }, skillIcon(k.id, 36), h('b', null, `${lv}/${k.max}`)), h('span', { class: 'name' }, k.name));
      }))),
    skillDetail(ctx, chosen),
  ];
}
function skillDetail(ctx, k) {
  const S = ctx.game.S, p = S.player, lv = p.skills[k.id] ?? 0, why = canLearn(p, k.id), at = Math.max(1, lv), n = f => String(Math.round(f * 100) / 100);
  const needs = Object.entries(k.needs);
  return h('section', { class: 'detail' },
    h('h3', null, skillIcon(k.id, 28), k.name, h('small', null, `${TYPES[k.type]}${k.element && k.element !== 'neutral' ? `, ${k.element}` : ''}`)),
    lv ? h('p', null, h('b', null, `Level ${lv}: `), k.text(lv)) : null,
    lv < k.max ? h('p', { class: lv ? 'dim' : '' }, h('b', null, `${lv ? 'Next level' : 'At level 1'}: `), k.text(lv + 1)) : null,
    k.type === 'passive' ? null : facts([['SP', n(k.sp(at))], k.cast(at) ? ['Casting', `${n(castTime(S, p, k.id, at))} s`] : null, k.cooldown(at) ? ['Ready again', `${n(k.cooldown(at))} s`] : null, k.range === 0 ? null : ['Reach', k.range === null ? 'as the weapon' : `${n(k.range)} cells`], k.weapons ? ['Needs', k.weapons.join(', ')] : null]),
    needs.length ? h('p', { class: 'needsline' }, 'First: ', needs.map(([id, l], i) => h('span', { class: (p.skills[id] ?? 0) >= l ? 'met' : 'unmet' }, `${i ? ', ' : ''}${SKILLS[id].name} ${l}`))) : null,
    row(lv < k.max ? button(lv ? `Raise to level ${lv + 1}` : 'Learn', () => { const said = learnSkill(S, p, k.id); if (!said) ctx.learned(k.id); ctx.run(said, 'point'); }, { off: why, class: 'main' }) : h('b', { class: 'done' }, 'Mastered'), why && lv < k.max ? h('span', { class: 'dim' }, why) : null),
    lv && k.type !== 'passive' ? slotPicker(ctx, { skill: k.id }) : null);
}

/* ================================================================ Bag */

const BAG = [['all', 'All', () => true], ['use', 'Use', i => i.kind === 'use' || i.kind === 'food'], ['gear', 'Gear', i => i.kind === 'gear' || i.kind === 'ammo'], ['card', 'Cards', i => i.kind === 'card'], ['gift', 'Gifts', i => i.kind === 'gift'], ['stuff', 'Materials', i => ['material', 'loot', 'fish', 'seed'].includes(i.kind)], ['home', 'Home', i => i.kind === 'furniture']];

/** The bag as one list: { id, item, n } for things that stack, { id: uid, item } for gear. */
export function contents(S, keep = () => true) {
  const order = Object.keys(KINDS);
  return [...Object.entries(S.bag).map(([id, n]) => ({ id, item: id, n })), ...Object.keys(S.gear).filter(id => !isWorn(S, id)).map(id => ({ id, item: S.gear[id].item, uid: id }))]
    .filter(e => ITEMS[e.item] && keep(ITEMS[e.item])).sort((a, b) => order.indexOf(ITEMS[a.item].kind) - order.indexOf(ITEMS[b.item].kind) || ITEMS[a.item].name.localeCompare(ITEMS[b.item].name));
}

function bag(ctx, v) {
  const S = ctx.game.S, d = derive(S, S.player), find = (v.find ?? '').toLowerCase();
  v.tab ??= 'all';
  const list = contents(S, i => (find ? i.name.toLowerCase().includes(find) : BAG.find(([id]) => id === v.tab)[2](i))), chosen = list.find(e => e.id === v.id) ?? null;
  return [
    h('div', { class: 'head' }, tabs(BAG.map(([id, name]) => [id, name]), v.tab, id => { v.tab = id; v.find = ''; ctx.refresh(); }, 'Kind')),
    h('label', { class: 'find' }, glyph('search', 18), h('input', { type: 'search', placeholder: 'Search the bag', 'aria-label': 'Search the bag', value: v.find ?? '', oninput: e => { v.find = e.target.value; ctx.refresh(); } })),
    list.length ? h('div', { class: 'grid', role: 'group', 'aria-label': 'Things in the bag' }, list.map(e => h('button', { key: e.id, type: 'button', class: `thing${e === chosen ? ' on' : ''}`, 'aria-pressed': String(e === chosen), 'aria-label': `${e.uid ? goodsName(S, e.uid) : ITEMS[e.item].name}${e.n > 1 ? `, ${e.n}` : ''}`, 'data-tip': e.uid ? goodsName(S, e.uid) : ITEMS[e.item].name, 'data-drag': ITEMS[e.item].use ? JSON.stringify({ item: e.item }) : null, onclick: ev => { v.id = e.id; ctx.refresh(); if (ctx.small()) ev.currentTarget.closest('.body').querySelector('.detail')?.scrollIntoView({ block: 'nearest' }); }, ondblclick: () => ctx.run(mainUse(ctx, e), 'use') },
      itemIcon(e.item, 36), e.n > 1 ? h('small', null, e.n) : e.uid && S.gear[e.uid].refine ? h('small', null, `+${S.gear[e.uid].refine}`) : null)))
      : dim(find ? 'Nothing by that name.' : v.tab === 'all' ? 'The bag is empty. Monsters drop things, and shops sell them.' : 'Nothing of this kind.'),
    chosen ? thing(ctx, chosen) : list.length ? dim('Choose something to see what it does.') : null,
    h('div', { class: 'foot' }, bar(d.weight / d.maxWeight, d.weight > d.maxWeight * 0.9 ? 'load danger' : 'load', 'Weight', `${say(d.weight)} of ${say(d.maxWeight)} carried`), h('span', { class: 'coins' }, glyph('coin', 18), say(S.coins))),
  ];
}
/** What a double tap does: wear gear, use the rest. */
const mainUse = (ctx, e) => (e.uid ? equip(ctx.game.S, ctx.game.S.player, e.uid) : useItem(ctx.game.S, e.item));

function thing(ctx, e) {
  const S = ctx.game.S, it = ITEMS[e.item], buttons = [];
  let more = null;
  if (it.use) buttons.push(button(it.kind === 'food' ? 'Eat' : 'Use', () => ctx.run(useItem(S, e.item), 'use'), { class: 'main' }));
  if (it.kind === 'ammo') buttons.push(button(S.flags.ammo === e.item ? 'Put away' : 'Use these arrows', () => ctx.run(useItem(S, e.item), 'use'), { class: 'main' }));
  if (e.uid) { const c = compare(S, S.player, e.uid); more = [cardsOf(S, e.uid), h('p', { class: 'label' }, 'If you wore it'), comparison(c)]; buttons.push(button('Wear', () => ctx.run(equip(S, S.player, e.uid), 'wear'), { off: c.why ?? null, class: 'main' })); }
  if (it.kind === 'furniture') buttons.push(button('Place at home', () => { ctx.closePanels(); ctx.game.setAim({ furniture: e.item, dir: 0 }); ctx.refresh(); }, { off: S.player.map === 'home' ? null : 'Only inside your cottage', class: 'main' }));
  if (it.kind === 'card') {
    const homes = Object.keys(S.gear).filter(uid => { const g = S.gear[uid], i = ITEMS[g.item]; return i.slot === it.fits && g.cards.length < (i.slots ?? 0) && (!isWorn(S, uid) || Object.values(S.player.equip).includes(uid)); });
    more = homes.length ? [h('p', { class: 'label' }, 'Put it into (for good)'), h('div', { class: 'wrap' }, homes.map(uid => button(`${goodsName(S, uid)}${isWorn(S, uid) ? ' (worn)' : ''}`, () => ctx.run(setCard(S, uid, e.item), 'card'), { key: uid })))] : dim(`You have no ${SLOTS[it.fits].toLowerCase()} with a free slot.`);
  }
  return h('section', { class: 'detail' }, h('h3', null, itemIcon(e.item, 28), e.uid ? goodsName(S, e.uid) : it.name, h('small', null, `${KINDS[it.kind]}${e.n > 1 ? `, ${e.n}` : ''}`)),
    itemLines(e.item).map(t => h('p', { class: 'does' }, t)), h('p', { class: 'story' }, it.text), more, buttons.length ? row(buttons) : null, it.use ? slotPicker(ctx, { item: e.item }) : null,
    dim(`Weighs ${it.weight}. Worth ${say(it.price)} coins new.`));
}

/* ================================================================ Life */

function life(ctx, v) {
  const S = ctx.game.S;
  v.tab ??= 'needs';
  return [h('div', { class: 'head' }, tabs([['needs', 'Needs and mood'], ['wishes', 'Wishes'], ['skills', 'Life skills'], ['work', 'Work'], ['me', 'Traits']], v.tab, id => { v.tab = id; ctx.refresh(); })), ...{ needs: needsTab, wishes: wishesTab, skills: lifeSkills, work, me }[v.tab](ctx, S)];
}
function needsTab(ctx, S) {
  const m = mood(S);
  return [
    h('div', { class: 'needlist' }, Object.entries(NEEDS).map(([id, n]) => h('div', { key: id, class: `needrow ${needTone(S.life.needs[id])}` }, glyph(id, 22), h('span', null, n.name), bar(S.life.needs[id] / 100, 'level', n.name)))),
    h('h3', null, `Mood: ${m.name}`, h('small', null, `${m.value > 0 ? '+' : ''}${m.value}`)),
    dim('A good mood adds up to 8% to your attacks, and people say yes more easily.'),
    m.moodlets.length ? h('ul', { class: 'moodlets' }, m.moodlets.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value)).map(x => h('li', { key: x.id, class: x.value > 0 ? 'up' : 'down' }, h('b', null, `${x.value > 0 ? '+' : ''}${x.value}`), h('div', null, h('strong', null, x.name), h('span', null, x.text)), h('small', null, x.until ? left(x.until - S.clock) : 'while it lasts')))) : dim('Nothing much on his mind.'),
  ];
}
function wishesTab(ctx, S) {
  const all = wishes(S), great = all.find(w => w.lifetime), small = all.filter(w => !w.lifetime), promised = small.filter(w => w.promised), offered = small.filter(w => !w.promised);
  const meter = w => bar(w.count / w.n, 'work', w.name, `${say(w.count)} of ${say(w.n)}`);
  return [
    h('section', { class: 'great' }, h('h3', null, glyph('star', 20), great.name), h('p', null, great.text), great.done ? h('b', { class: 'done' }, 'Done, and nobody can take it away') : meter(great)),
    h('h3', null, 'Promised', h('small', null, `${promised.length} of 3`)), promised.length ? h('ul', { class: 'wishes' }, promised.map(w => h('li', { key: w.id }, h('div', null, h('strong', null, w.name), meter(w)), h('small', null, left(w.until - S.clock))))) : dim('Promise yourself something. Only promised wishes count, and they pay in coins, experience and a good mood.'),
    h('h3', null, 'He would like to'), h('ul', { class: 'wishes' }, offered.map(w => h('li', { key: w.id }, h('div', null, h('strong', null, w.name), h('span', { class: 'dim' }, `Mood +${w.value} when it comes true`)), button('Promise', () => ctx.run(promise(S, w.id), 'point'), { off: promised.length >= 3 ? 'No more than 3 promises at a time' : null })))),
  ];
}
function lifeSkills(ctx, S) {
  return [h('ul', { class: 'crafts' }, Object.entries(LIFE_SKILLS).map(([id, k]) => {
    const s = S.life.skills[id], next = Object.entries(k.unlocks).find(([lv]) => +lv > s.lv);
    return h('li', { key: id }, h('div', { class: 'line' }, h('strong', null, k.name), h('b', null, `Level ${s.lv}`)), bar(s.lv >= 10 ? 1 : s.xp / skillXp(s.lv), 'work', `${k.name}, level ${s.lv}`), h('span', { class: 'dim' }, next ? `Level ${next[0]}: ${next[1]}` : s.lv >= 10 ? 'Mastered' : k.text));
  }))];
}
function work(ctx, S) {
  const c = careerInfo(S);
  if (!c) return [h('p', null, 'You have no job. The notice board in the square and the hunting board in the guild take names.'), dim('Work pays coins for every shift, teaches life skills and has eight ranks to climb.')];
  const needs = !c.needs ? null : c.needs.playerLevel ? `level ${c.needs.playerLevel}` : `${c.needs.skills.map(id => LIFE_SKILLS[id].name).join(' or ')} level ${c.needs.level}`;
  return [h('h3', null, c.title, h('small', null, c.name)), facts([['Pay', `${c.pay} coins a shift`], ['Hours', `${c.from}:00 to ${c.to}:00`], ['Where', c.where], ['Days', c.days.map(x => x.slice(0, 3)).join(', ')], ['Missed', c.missed ? `${c.missed} of 4 before they let you go` : 'none']]),
    h('p', { class: 'label' }, 'How they think of your work'), bar(c.perf / 100, 'work', 'Performance', `${Math.round(c.perf)}%`), c.next ? dim(`At 100% you become ${c.next}${needs ? `, if you have ${needs}` : ''}.`) : dim('There is nothing above this. You are the top.'), dim('Leave the job at any board.')];
}
const me = (ctx, S) => [h('ul', { class: 'traits' }, S.life.traits.map(id => h('li', { key: id }, h('strong', null, TRAITS[id].name), h('span', null, TRAITS[id].text)))), S.life.traits.length ? null : dim('A man of no particular habits.')];

/* ================================================================ People */

const SWEET = ['crush', 'sweetheart', 'fiancee', 'wife'];
const WHO = [['all', 'Everyone', () => true], ['love', 'Sweethearts', r => SWEET.includes(r.stage)], ['friends', 'Friends', r => r.friend >= 25], ['mates', 'Companions', (r, who) => who.joins]];
export const hearts = (r, who) => [bar(Math.abs(r.friend) / 100, r.friend < 0 ? 'cold' : 'friend', 'Friendship', `Friendship ${Math.round(r.friend)}`), who.female ? bar(r.love / 100, 'love', 'Love', `Love ${Math.round(r.love)}`) : null];

function people(ctx, v) {
  const S = ctx.game.S;
  v.tab ??= 'all';
  const met = Object.values(PEOPLE).map(who => ({ who, r: relation(S, who.id) })).filter(x => x.r.met), list = met.filter(({ r, who }) => WHO.find(([id]) => id === v.tab)[2](r, who)).sort((a, b) => b.r.friend + b.r.love - a.r.friend - a.r.love);
  if (v.id && !met.some(x => x.who.id === v.id)) v.id = null;
  if (v.id) return person(ctx, v);
  return [
    h('div', { class: 'head' }, tabs(WHO.map(([id, name]) => [id, name]), v.tab, id => { v.tab = id; ctx.refresh(); }, 'Show')),
    list.length ? h('ul', { class: 'folk' }, list.map(({ who, r }) => h('li', { key: who.id }, h('button', { type: 'button', onclick: () => { v.id = who.id; ctx.refresh(); }, 'aria-label': `${who.name}, ${STAGES[r.stage]}` }, portrait(who.look, 52, { female: who.female, mood: SWEET.includes(r.stage) ? 'love' : r.friend < -20 ? 'angry' : 'neutral' }), h('span', { class: 'who' }, h('span', { class: 'line' }, h('strong', null, who.name), h('small', null, STAGES[r.stage])), h('span', { class: 'bars' }, hearts(r, who)))))))
      : dim(met.length ? 'Nobody here yet. These things take time.' : 'You have not met anyone yet. Walk up to somebody and tap them.'),
    dim(`${met.length} of ${Object.keys(PEOPLE).length} people met.`),
  ];
}
function person(ctx, v) {
  const S = ctx.game.S, who = PEOPLE[v.id], r = relation(S, v.id), { place } = placeOf(S, v.id), p = S.people[v.id], at = PLACES[place], here = p.map === S.player.map && !p.hidden, Her = who.female ? 'She' : 'He';
  return [
    button([glyph('back', 18), 'Everyone'], () => { v.id = null; ctx.refresh(); }, { class: 'small', key: 'back' }),
    h('div', { class: 'sheet' }, h('div', { class: 'doll' }, portrait(who.look, 120, { female: who.female, mood: r.stage === 'stranger' ? 'neutral' : SWEET.includes(r.stage) ? 'love' : r.friend >= 25 ? 'happy' : r.friend < -20 ? 'angry' : 'neutral' })),
      h('div', { class: 'who' }, h('h3', null, who.name), h('p', null, `${who.role}. ${cap(who.species)}, ${who.age} years old.`), h('p', { class: 'stage' }, STAGES[r.stage]), hearts(r, who))),
    h('p', { class: 'story' }, who.bio),
    facts([['Now', here ? 'right here' : S.party.includes(v.id) ? 'with you' : `probably ${at.hidden ? 'at home' : at.name.replace(/^(The|At|By|In|On|Behind)\b/, m => m.toLowerCase())}, ${MAPS[at.map].name}`], ['Fights as', `${CLASSES[who.job].name}, level ${p.lv}`], who.joins ? null : ['Adventure', `${Her} stays in town`]]),
    h('p', { class: 'label' }, 'What you have found out'),
    h('div', { class: 'wrap' }, r.known.map(t => h('span', { key: t, class: 'tag', 'data-tip': TRAITS[t].text }, TRAITS[t].name)), Array.from({ length: who.traits.length - r.known.length }, (_, i) => h('span', { key: `x${i}`, class: 'tag unknown' }, 'Not known yet'))),
    r.tastes.length ? h('p', null, h('b', null, 'Likes '), r.tastes.map(t => TASTES[t]).join(', ')) : null, r.loved.length ? h('p', null, h('b', null, 'Loves '), r.loved.map(i => ITEMS[i].name).join(', ')) : null, r.hated.length ? h('p', null, h('b', null, 'Dislikes '), r.hated.map(t => TASTES[t]).join(', ')) : null,
    r.memories.length ? [h('p', { class: 'label' }, 'Between you'), h('ul', { class: 'memories' }, r.memories.map((m, i) => h('li', { key: `${m.day}${m.what}${i}` }, h('small', null, `Day ${m.day}`), m.text)))] : null,
  ];
}

/* ================================================================ Quests */

function quests(ctx, v) {
  const S = ctx.game.S, all = Object.values(QUESTS).map(q => ({ q, state: questState(S, q.id) }));
  v.tab ??= 'now';
  const now = all.filter(x => x.state === 'active' || x.state === 'ready'), open = all.filter(x => x.state === 'open' && S.social[x.q.giver].met), done = all.filter(x => S.quests[x.q.id]?.done), list = { now, open, done }[v.tab], tracked = trackedQuests(S);
  return [
    h('div', { class: 'head' }, tabs([['now', 'Under way', now.length], ['open', 'Asked for', open.length], ['done', 'Done', done.length]], v.tab, id => { v.tab = id; ctx.refresh(); })),
    list.length ? h('ul', { class: 'quests' }, list.map(({ q, state }) => {
      const giver = PEOPLE[q.giver], on = v.id === q.id, following = (S.flags.tracked ?? []).includes(q.id);
      return h('li', { key: q.id, class: state }, h('button', { type: 'button', class: 'top', 'aria-expanded': String(on), onclick: () => { v.id = on ? null : q.id; ctx.refresh(); } }, q.main ? glyph('star', 18) : glyph('quests', 18), h('span', null, h('strong', null, q.name), h('small', null, v.tab === 'now' ? (state === 'ready' ? `Done. Report to ${giver.name}` : goalText(S, q.id)) : `${giver.name}, level ${q.lv}`))),
        on ? h('div', { class: 'body' }, h('p', null, v.tab === 'done' ? q.done : q.text), v.tab === 'now' ? where(S, q) : null, reward(q), v.tab === 'open' ? dim(`Talk to ${giver.name} to take it on.`) : null,
          v.tab === 'now' ? button(following ? 'Stop following' : 'Follow on screen', () => { const set = (S.flags.tracked ?? []).filter(id => id !== q.id && S.quests[id] && !S.quests[id].done); S.flags.tracked = following ? set : [...set.slice(-2), q.id]; ctx.refresh(); }, { class: 'small' }) : null) : null);
    })) : dim({ now: 'Nothing under way. Aldous, the mayor, has a favour to ask, and the hunting board always has work.', open: 'Nobody you know is asking for anything just now.', done: 'Nothing finished yet.' }[v.tab]),
    v.tab === 'now' && now.length > 3 && tracked.length ? dim('Up to three are followed on screen.') : null,
  ];
}
function where(S, q) {
  const { goal } = q, kind = MONSTERS[goal.kill];
  if (kind) return h('div', { class: 'piece' }, monster(kind, 44), dim(`${kind.name}, level ${kind.lv}, ${kind.mood === 'feral' ? 'feral' : 'calm'}. Lives in ${homesOf(goal.kill).join(' and ')}.`));
  if (goal.bring) { const from = Object.values(MONSTERS).filter(m => m.drops.some(d => d.item === goal.bring)); return from.length ? dim(`Dropped by ${from.map(m => `${m.name} (${homesOf(m.id).join(', ')})`).slice(0, 3).join(', ')}.`) : null; }
  return goal.reach ? dim(`${MAPS[goal.reach].name}, levels ${MAPS[goal.reach].lv?.join(' to ')}.`) : null;
}
export function reward({ reward: r }) {
  return h('div', { class: 'reward' }, h('span', { class: 'label' }, 'Reward'), r.coins ? h('span', null, glyph('coin', 18), say(r.coins)) : null, r.exp ? h('span', null, `${say(r.exp)} exp`) : null, r.jobExp ? h('span', null, `${say(r.jobExp)} job exp`) : null, Object.entries(r.items ?? {}).map(([id, n]) => h('span', { key: id, 'data-tip': itemLines(id).join('\n') }, itemIcon(id, 22), `${ITEMS[id].name}${n > 1 ? ` x${n}` : ''}`)));
}

/* ================================================================ Map */

/** Where each land lies on the map of the world, in hundredths. Dungeons hang off the land they open from. */
const LANDS = { hollowmere: [82, 27], meadow: [82, 49], mine: [82, 72], woods: [50, 49], shore: [50, 72], desert: [18, 72], crypt: [18, 94], marsh: [18, 49], snowfield: [18, 27], ruins: [18, 7], keep: [50, 7] };
const inTown = S => (LANDS[S.player.map] ? S.player.map : 'hollowmere');

function map(ctx, v) {
  const S = ctx.game.S, here = MAPS[S.player.map];
  v.tab ??= 'here';
  const head = h('div', { class: 'head' }, tabs([['here', here.name], ['world', 'The world']], v.tab, id => { v.tab = id; ctx.refresh(); }));
  if (v.tab === 'world') return [head, world(S), dim('Teal is where you are, a dashed frame is somewhere you have never been, and red numbers are far above you. Waystones carry you between places you know.')];
  const room = ctx.room(), k = Math.min(room.w / here.w, room.h / here.h), W = Math.round(here.w * k), H = Math.round(here.h * k), moving = Math.floor(S.clock * 4);
  return [head,
    h('div', { class: 'mapbox', style: `width:${W}px;height:${H}px` }, picture(`map${here.id}${moving}`, [W, H], c => drawMap(c, S, { x: 0, y: 0, k: W / here.w }), { onclick: e => { const b = e.currentTarget.getBoundingClientRect(); ctx.game.order({ do: 'walk', x: (e.clientX - b.left) / b.width * here.w, y: (e.clientY - b.top) / b.height * here.h }); }, role: 'img', 'aria-hidden': null, 'aria-label': `Map of ${here.name}`, 'data-tip': 'Tap to walk there' })),
    h('ul', { class: 'legend' }, [['you', 'You'], ['person', 'People'], ['love', 'Sweethearts'], ['feral', 'Feral'], ['calm', 'Calm'], ['gate', 'Ways out']].map(([id, name]) => h('li', { key: id }, h('i', { style: `background:${DOTS[id]}` }), name))),
    h('h3', null, 'Ways out'), h('ul', { class: 'ways' }, here.portals.map((g, i) => h('li', { key: i }, button([h('span', null, MAPS[g.to.map].name), h('small', null, `${Math.round(distance(S.player, g))} cells`)], () => ctx.run((ctx.game.order({ do: 'walk', x: g.x + 0.5, y: g.y + 0.5 }), null))))))];
}
function world(S) {
  const at = id => LANDS[id], roads = [];
  for (const id in LANDS) for (const g of MAPS[id].portals) if (LANDS[g.to.map] && id < g.to.map) roads.push([id, g.to.map]);
  return h('div', { class: 'world' }, h('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, roads.map(([a, b]) => h('path', { key: a + b, class: S.flags[`been:${a}`] && S.flags[`been:${b}`] ? 'met' : '', d: `M${at(a)[0]} ${at(a)[1]}L${at(b)[0]} ${at(b)[1]}` }))),
    Object.entries(LANDS).map(([id, [x, y]]) => { const m = MAPS[id], been = !!S.flags[`been:${id}`], me = inTown(S) === id;
      return h('div', { key: id, class: `land ${been ? 'been' : ''}${me ? ' me' : ''}${m.lv && S.player.lv + 6 < m.lv[0] ? ' far' : ''}`, style: `left:${x}%;top:${y}%` }, h('b', null, m.name), h('small', null, `${m.lv ? `Level ${m.lv[0]} to ${m.lv[1]}` : 'Safe'}`)); }));
}

/* ================================================================ Companions */

function party(ctx, v) {
  const S = ctx.game.S;
  if (!S.party.length) return [h('p', null, 'Nobody is with you. Up to two friends can come along: they fight what you fight, heal, and grow stronger beside you.'), dim('Talk to someone who can fight, get to be friends, and ask them to come. The higher their level over yours, the better they need to know you.')];
  if (!S.party.includes(v.who)) v.who = S.party[0];
  const a = S.people[v.who], who = PEOPLE[v.who], d = derive(S, a), c = CLASSES[a.job], slot = v.slot ??= 'weapon';
  return [
    S.party.length > 1 ? h('div', { class: 'head' }, tabs(S.party.map(id => [id, PEOPLE[id].name]), v.who, id => { v.who = id; ctx.refresh(); }, 'Companion')) : null,
    h('div', { class: 'sheet' }, h('div', { class: 'doll' }, portrait(a.look, 104, { female: a.female, mood: alive(a) ? 'happy' : 'sad' }), h('strong', null, a.name), h('span', null, `${c.name}, level ${a.lv}`)),
      h('div', { class: 'who' }, bar(a.hp / d.maxHp, 'hp', 'Health', `HP ${Math.ceil(a.hp)} / ${d.maxHp}`), bar(a.sp / d.maxSp, 'sp', 'Spirit', `SP ${Math.floor(a.sp)} / ${d.maxSp}`), bar(a.lv >= 99 ? 1 : a.exp / expFor(a.lv), 'exp', 'Experience'), bar(a.jobLv >= c.maxJob ? 1 : a.jobExp / jobExpFor(c.tier, a.jobLv), 'jobexp', 'Job experience'), hearts(relation(S, v.who), who))),
    facts([['Attack', `${d.atk[0]} to ${d.atk[1]}`], ['Magic', `${d.matk[0]} to ${d.matk[1]}`], ['Armour', `${Math.round(d.def)}% +${d.softDef}`], ['Hit', d.hit], ['Flee', d.flee], ['Attacks', `${(1 / d.delay).toFixed(2)} a second`]]),
    h('h3', null, 'Gear'), h('div', { class: 'slots', role: 'group', 'aria-label': `${a.name}'s equipment` }, Object.entries(SLOTS).map(([id, name]) => { const uid = a.equip[id]; return h('button', { key: id, type: 'button', class: `gear${slot === id ? ' on' : ''}`, 'aria-pressed': String(slot === id), onclick: () => { v.slot = id; ctx.refresh(); } }, uid ? itemIcon(S.gear[uid].item, 32) : h('span', { class: 'none' }), h('span', null, h('small', null, name), uid ? goodsName(S, uid) : 'Nothing')); })),
    worn(ctx, a, slot),
    h('h3', null, 'Skills'), h('div', { class: 'wrap' }, Object.entries(a.skills).map(([id, lv]) => h('span', { key: id, class: 'tag skilltag', 'data-tip': SKILLS[id].text(lv) }, skillIcon(id, 20), `${SKILLS[id].name} ${lv}`))),
    dim('Companions spend their own points, and use what they know when it helps.'),
  ];
}

export const PANELS = {
  character: { title: 'Character', draw: character }, skills: { title: 'Skills', draw: skills }, bag: { title: 'Bag', draw: bag }, life: { title: 'Life', draw: life },
  people: { title: 'People', draw: people }, quests: { title: 'Quests', draw: quests }, map: { title: 'Map', draw: map }, party: { title: 'Companions', draw: party },
};
