/**
 * The screens that hold the world still: talk, shops, the smithy, cooking, boards, waystones, the menu.
 * Each is { title, draw(ctx, v), size }; `v` is what it was opened with plus what has been chosen in it.
 */
import { TURNS } from '../art.js';
import { distance } from '../state.js';
import { CLASSES } from '../data/classes.js';
import { ITEMS, SHOPS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { PEOPLE } from '../data/people.js';
import { QUESTS } from '../data/quests.js';
import { SKILLS } from '../data/skills.js';
import { FADE } from '../data/talk.js';
import { MAX_REFINE, changeClass, nextClasses, refine, refineChance, refineCost, setCard } from '../rules/combat.js';
import { CAREERS, LIFE_SKILLS, RECIPES, actionsFor, skillLevel, startAct } from '../rules/life.js';
import { STAGES, gift, interact, line, relation, socialOptions, tagsOf, taste } from '../rules/social.js';
import { acceptQuest, buy, buyPrice, finishQuest, hunted, isWorn, moveTo, putAway, questState, sell, sellPrice } from '../world.js';
import { button, h, row, say, tabs } from './dom.js';
import { glyph } from './glyphs.js';
import { goalText } from './hud.js';
import { contents, hearts, reward } from './panels.js';
import { SLOTS, STATS, cap, compare, comparison, goodsName, itemIcon, itemLines, kindOf, portrait, skillIcon } from './words.js';

const dim = (...t) => h('p', { class: 'dim' }, ...t);

/* ================================================================ Talk */

const GROUPS = [['friendly', 'Friendly'], ['funny', 'Funny'], ['romantic', 'Romantic'], ['special', 'Together'], ['mean', 'Mean']];
const SWEET = ['crush', 'sweetheart', 'fiancee', 'wife'];
const COLD = ['rival', 'enemy', 'ex'];

function usualFace(r) { return COLD.includes(r.stage) || r.feel < -25 ? 'angry' : SWEET.includes(r.stage) ? 'love' : r.friend >= 25 ? 'happy' : 'neutral'; }
function faceAfter(group, said, r) {
  if (group === 'mean') return said.accepted ? 'neutral' : r.friend < -20 ? 'angry' : 'sad';
  if (!said.accepted) return group === 'romantic' ? 'shy' : 'neutral';
  return group === 'romantic' ? (r.love >= 30 ? 'love' : 'shy') : 'happy';
}

/** What to say when the talk begins: hers first, since he walked up to her. */
export function beginTalk(S, id) {
  const r = relation(S, id), who = PEOPLE[id];
  if (S.people[id].act === 'sleep') return { who: id, tab: 'friendly', asleep: true, said: [{ text: `${who.name} is asleep.`, aside: true }] };
  if (!r.met) return { who: id, tab: 'friendly', said: [{ text: `${who.name}, ${who.role.toLowerCase()}. You have not met.`, aside: true }] };
  const ready = questsOf(S, id).some(q => questState(S, q.id) === 'ready');
  return { who: id, tab: ready ? 'quests' : 'friendly', face: usualFace(r), said: [{ text: line(S, id, COLD.includes(r.stage) || r.feel < -25 ? 'helloCold' : SWEET.includes(r.stage) ? 'helloLove' : 'hello') }] };
}
const questsOf = (S, id) => Object.values(QUESTS).filter(q => q.giver === id && ['open', 'active', 'ready'].includes(questState(S, q.id)));

function talk(ctx, v) {
  const S = ctx.game.S, who = PEOPLE[v.who], r = relation(S, v.who), options = socialOptions(S, v.who), quests = questsOf(S, v.who), shops = Object.values(SHOPS).filter(s => s.keeper === v.who);
  const list = [...GROUPS.filter(([id]) => options.some(o => o.group === id)), ...(quests.length ? [['quests', 'Quests', quests.length]] : []), ...(r.met && !v.asleep ? [['gifts', 'Gifts']] : [])];
  if (!list.some(([id]) => id === v.tab)) v.tab = list[0]?.[0];
  const heard = (said, group) => {
    const after = relation(S, v.who);
    v.said = [...(said.you ? [{ text: said.you, me: true }] : []), { text: said.reply }];
    v.face = faceAfter(group, said, after);
    v.change = [['Friendship', said.friend], ['Love', said.love]].filter(([, n]) => Math.abs(n) >= 0.1).map(([name, n]) => ({ name, n: `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`, up: n > 0 }));
    v.turn = (v.turn ?? 0) + 1;
    ctx.sound.blip(who);
    if (said.friend + said.love > 0 && group === 'romantic') ctx.sound.play('heart');
    ctx.refresh();
  };
  const choose = o => {
    const from = S.fx.length, said = interact(S, v.who, o.id);
    heard(said, o.group);
    if (o.id === 'leave-party' || (said.accepted && o.id.startsWith('date:'))) v.parting = true;
    if (!said.accepted || (o.id !== 'stay-night' && o.id !== 'wed')) return;
    const told = S.fx.slice(from).filter(e => e.t === 'note').map(e => e.text);
    ctx.fade(o.id === 'wed' ? told.find(t => t.includes('husband and wife')) ?? told[0] : told.find(t => FADE.includes(t)) ?? FADE[0]);
  };
  return [
    h('div', { class: 'talk' },
      h('div', { class: 'faceside' }, h('div', { class: 'big' }, portrait(who.look, ctx.small() ? 124 : 236, { female: who.female, mood: v.asleep ? 'neutral' : v.face ?? usualFace(r), label: `${who.name} looks ${{ happy: 'pleased', love: 'in love', sad: 'sad', angry: 'angry', shy: 'bashful' }[v.face ?? usualFace(r)] ?? 'calm'}` })),
        h('div', { class: 'who' }, h('h2', null, who.name), h('p', { class: 'dim' }, who.role), h('p', { class: 'stage' }, r.met ? STAGES[r.stage] : 'Not met yet'), hearts(r, who),
          h('p', { class: 'change', key: `c${v.turn ?? 0}`, role: 'status' }, (v.change ?? []).map(c => h('span', { class: c.up ? 'up' : 'down' }, `${c.name} ${c.n}`))))),
      h('div', { class: 'wordside' },
        h('div', { class: 'speech', 'aria-live': 'polite' }, v.said.map((l, i) => h('p', { key: `${v.turn ?? 0}${i}`, class: l.me ? 'me' : l.aside ? 'aside' : 'them' }, l.me ? h('b', null, 'You') : l.aside ? null : h('b', null, who.name), l.text))),
        list.length ? tabs(list, v.tab, id => { v.tab = id; v.quest = null; ctx.refresh(); }, 'What to do') : null,
        h('div', { class: 'choices-box', key: v.tab }, v.tab === 'quests' ? talkQuests(ctx, v, quests) : v.tab === 'gifts' ? gifts(ctx, v, item => heard(gift(S, v.who, item), 'friendly'))
          : h('div', { class: 'options' }, options.filter(o => o.group === v.tab).map((o, i, all) => [o.id.startsWith('date:') && !all[i - 1]?.id.startsWith('date:') ? h('p', { class: 'label', key: 'now' }, 'Go somewhere together now') : null, h('button', { key: o.id, type: 'button', class: `option ${o.group}`, 'aria-disabled': o.ok ? null : 'true', onclick: () => (o.ok ? choose(o) : ctx.toast(o.why, 'bad')) }, h('span', null, o.name), o.ok ? null : h('small', null, o.why))]))),
        h('div', { class: 'ends' }, shops.map(s => button([glyph('shop', 18), 'See the goods'], () => ctx.open('shop', { shop: s.id }), { key: s.id, off: v.asleep ? `${who.name} is asleep` : null })), v.who === 'tamsin' && !v.asleep ? button([glyph('sword', 18), 'Refining and cards'], () => ctx.open('smith')) : null, h('span', { class: 'grow' }), button(v.parting ? 'Off you go' : 'Goodbye', () => ctx.close(), { class: 'main' })))),
  ];
}
function talkQuests(ctx, v, list) {
  const S = ctx.game.S;
  return h('ul', { class: 'quests' }, list.map(q => {
    const state = questState(S, q.id);
    return h('li', { key: q.id, class: state }, h('div', { class: 'top' }, glyph(q.main ? 'star' : 'quests', 18), h('span', null, h('strong', null, q.name), h('small', null, `Level ${q.lv}${state === 'open' ? '' : `, ${state === 'ready' ? 'done' : goalText(S, q.id)}`}`))),
      h('div', { class: 'body' }, h('p', null, q.text), reward(q), state === 'open' ? button('I will do it', () => { acceptQuest(S, q.id); v.said = [{ text: 'I will see to it.', me: true }]; v.face = 'happy'; v.turn = (v.turn ?? 0) + 1; ctx.sound.play('page'); ctx.refresh(); }, { class: 'main' })
        : state === 'ready' ? button('It is done', () => { if (!finishQuest(S, q.id)) return; v.said = [{ text: q.done }]; v.face = 'happy'; v.turn = (v.turn ?? 0) + 1; ctx.sound.play('quest'); ctx.refresh(); }, { class: 'main' }) : dim('Not finished yet.')));
  }));
}
function gifts(ctx, v, give) {
  const S = ctx.game.S, r = relation(S, v.who), list = contents(S, i => i.kind !== 'gear' && i.kind !== 'furniture').filter(e => !e.uid);
  // Only what he has found out so far may show; `taste` knows more than he does.
  const guess = item => (r.loved.includes(item) ? 'Loves it' : taste(v.who, item) > 0 && r.tastes.some(t => tagsOf(item).includes(t)) ? 'Would like it' : r.hated.some(t => tagsOf(item).includes(t)) ? 'Would not like it' : null);
  if (!list.length) return dim('There is nothing in your bag to give.');
  return h('div', { class: 'options gifts' }, list.sort((a, b) => (ITEMS[b.item].kind === 'gift') - (ITEMS[a.item].kind === 'gift')).map(e => h('button', { key: e.id, type: 'button', class: 'option', onclick: () => give(e.item) }, itemIcon(e.item, 28), h('span', null, ITEMS[e.item].name, e.n > 1 ? ` (${e.n})` : ''), guess(e.item) ? h('small', null, guess(e.item)) : null)));
}

/* ================================================================ Shops */

function shop(ctx, v) {
  const S = ctx.game.S, s = SHOPS[v.shop], buying = (v.tab ??= 'buy') === 'buy';
  const list = buying ? s.sells.map(item => ({ id: item, item })) : contents(S), chosen = list.find(e => e.id === v.id) ?? null, price = e => (buying ? buyPrice(S, e.item) : sellPrice(S, e.item));
  const most = chosen ? (ITEMS[chosen.item].kind === 'gear' ? 1 : buying ? Math.max(1, Math.min(99, Math.floor(S.coins / price(chosen)))) : chosen.n) : 1, n = Math.max(1, Math.min(v.n ?? 1, most));
  const deal = () => {
    const why = buying ? buy(S, v.shop, chosen.item, n) : sell(S, chosen.id, n);
    if (!why) { ctx.sound.play('coins'); ctx.toast(`${buying ? 'Bought' : 'Sold'}: ${chosen.uid ? ITEMS[chosen.item].name : `${n} ${ITEMS[chosen.item].name}`}`, 'good'); v.n = 1; }
    ctx.run(why);
  };
  return [
    h('div', { class: 'head' }, tabs([['buy', 'Buy'], ['sell', 'Sell']], v.tab, id => { v.tab = id; v.id = null; v.n = 1; ctx.refresh(); }), h('span', { class: 'coins' }, glyph('coin', 18), h('b', null, say(S.coins)))),
    h('div', { class: 'split' },
      list.length ? h('ul', { class: 'goods', tabindex: 0, 'aria-label': buying ? 'For sale' : 'Your things' }, list.map(e => h('li', { key: e.id }, h('button', { type: 'button', class: e === chosen ? 'on' : '', 'aria-pressed': String(e === chosen), onclick: () => { v.id = e.id; v.n = 1; ctx.refresh(); } }, itemIcon(e.item, 32), h('span', null, e.uid ? goodsName(S, e.uid) : ITEMS[e.item].name, h('small', null, !buying && e.n > 1 ? `You have ${e.n}` : kindOf(e.item))), h('b', { class: buying && price(e) > S.coins ? 'dear' : '' }, say(price(e))))))) : dim('Your bag has nothing in it.'),
      h('section', { class: 'detail' }, chosen ? [
        h('h3', null, itemIcon(chosen.item, 36), chosen.uid ? goodsName(S, chosen.uid) : ITEMS[chosen.item].name), itemLines(chosen.item).map(t => h('p', { class: 'does' }, t)), h('p', { class: 'story' }, ITEMS[chosen.item].text),
        ITEMS[chosen.item].kind === 'gear' ? [h('p', { class: 'label' }, `Against what you wear (${S.player.equip[ITEMS[chosen.item].slot] ? goodsName(S, S.player.equip[ITEMS[chosen.item].slot]) : 'nothing'})`), comparison(compare(S, S.player, chosen.id))] : dim(`You have ${S.bag[chosen.item] ?? 0}.`),
        most > 1 ? h('div', { class: 'amount' }, button(glyph('minus', 18), () => { v.n = Math.max(1, n - 1); ctx.refresh(); }, { 'aria-label': 'One fewer' }), h('input', { type: 'number', min: 1, max: most, value: n, 'aria-label': 'How many', oninput: e => { v.n = Math.max(1, Math.min(most, Math.floor(+e.target.value) || 1)); ctx.refresh(); }, onblur: () => ctx.refresh() }), button(glyph('plus', 18), () => { v.n = Math.min(most, n + 1); ctx.refresh(); }, { 'aria-label': 'One more' }), [10, most].filter((x, i, all) => x <= most && all.indexOf(x) === i && x > 1).map(x => button(x === most ? `${buying ? 'Most' : 'All'}: ${x}` : x, () => { v.n = x; ctx.refresh(); }, { key: x }))) : null,
        button(`${buying ? 'Buy' : 'Sell'} for ${say(price(chosen) * n)}`, deal, { class: 'main', off: buying && price(chosen) * n > S.coins ? 'Not enough coins' : null }),
      ] : dim(buying ? 'Choose something to see it better.' : `Shops pay about half. ${s.name} buys anything.`))),
  ];
}

/* ================================================================ The smithy: refining and cards */

function smith(ctx, v) {
  const S = ctx.game.S, mine = Object.keys(S.gear).filter(id => Object.values(S.player.equip).includes(id) || !isWorn(S, id));
  v.tab ??= 'refine';
  const list = mine.filter(id => (v.tab === 'refine' ? refineCost(S, id) : ITEMS[S.gear[id].item].slots)).sort((a, b) => isWorn(S, b) - isWorn(S, a)), uid = list.includes(v.id) ? v.id : null;
  return [
    h('div', { class: 'head' }, tabs([['refine', 'Refine'], ['cards', 'Set cards']], v.tab, id => { v.tab = id; v.id = null; v.sure = null; ctx.refresh(); }), h('span', { class: 'coins' }, glyph('coin', 18), h('b', null, say(S.coins)))),
    h('div', { class: 'split' }, list.length ? h('ul', { class: 'goods', tabindex: 0, 'aria-label': 'Your gear' }, list.map(id => h('li', { key: id }, h('button', { type: 'button', class: id === uid ? 'on' : '', 'aria-pressed': String(id === uid), onclick: () => { v.id = id; v.sure = null; ctx.refresh(); } }, itemIcon(S.gear[id].item, 32), h('span', null, goodsName(S, id), h('small', null, isWorn(S, id) ? 'Worn' : SLOTS[ITEMS[S.gear[id].item].slot])), v.tab === 'refine' ? h('b', null, S.gear[id].refine >= MAX_REFINE ? 'best' : `${refineChance(S, id)}%`) : h('b', null, `${S.gear[id].cards.length}/${ITEMS[S.gear[id].item].slots}`))))) : dim(v.tab === 'refine' ? 'You have nothing that can be refined.' : 'None of your gear has card slots.'),
      h('section', { class: 'detail' }, !uid ? dim(v.tab === 'refine' ? 'Refining makes weapons hit harder and armour hold better, step by step up to +10. The first steps are safe. After that, a failure breaks the piece.' : 'Monsters drop cards, very rarely. A card stays in its slot for good.') : v.tab === 'refine' ? refining(ctx, v, uid) : carding(ctx, uid))),
  ];
}
function refining(ctx, v, uid) {
  const S = ctx.game.S, g = S.gear[uid], cost = refineCost(S, uid), chance = refineChance(S, uid), ore = ITEMS[cost.ore], have = S.bag[cost.ore] ?? 0;
  if (g.refine >= MAX_REFINE) return [h('h3', null, goodsName(S, uid)), dim('It can\'t get any better.')];
  const strike = () => {
    const name = goodsName(S, uid);
    if (chance < 100 && v.sure !== uid) { v.sure = uid; return ctx.refresh(); }
    v.sure = null;
    const how = refine(S, uid);
    if (how === 'done') { ctx.sound.play('anvil'); ctx.toast(`It holds. ${goodsName(S, uid)}`, 'good'); } else if (how === 'broken') { ctx.sound.play('break'); ctx.toast(`${name} broke. Nothing is left of it.`, 'bad'); }
    ctx.run(how === 'done' || how === 'broken' ? null : how);
  };
  return [h('h3', null, itemIcon(g.item, 36), goodsName(S, uid)), h('p', null, `From +${g.refine} to +${g.refine + 1}.`), h('p', { class: chance < 100 ? 'risk' : 'does' }, chance === 100 ? 'Safe: this can\'t fail.' : `${chance}% chance. If it fails, the piece breaks and is lost${g.cards.length ? ', cards and all' : ''}.`),
    h('ul', { class: 'needs-list' }, h('li', { class: have ? 'met' : 'unmet' }, itemIcon(cost.ore, 24), `${ore.name}: ${have} of 1`), h('li', { class: S.coins >= cost.coins ? 'met' : 'unmet' }, glyph('coin', 20), `${say(cost.coins)} coins`)),
    row(button(v.sure === uid ? `Yes, risk it (${chance}%)` : 'Refine', strike, { class: v.sure === uid ? 'danger' : 'main', off: S.coins < cost.coins ? 'Not enough coins' : !have ? `You need ${ore.name}` : null }), v.sure === uid ? button('Leave it', () => { v.sure = null; ctx.refresh(); }) : null)];
}
function carding(ctx, uid) {
  const S = ctx.game.S, g = S.gear[uid], it = ITEMS[g.item], cards = Object.keys(S.bag).filter(id => ITEMS[id].kind === 'card' && ITEMS[id].fits === it.slot);
  return [h('h3', null, itemIcon(g.item, 36), goodsName(S, uid)), h('ul', { class: 'cards' }, Array.from({ length: it.slots }, (_, i) => h('li', { key: i, class: g.cards[i] ? '' : 'free' }, g.cards[i] ? `${ITEMS[g.cards[i]].name}: ${itemLines(g.cards[i]).slice(1).join(', ')}` : 'Free slot'))),
    g.cards.length >= it.slots ? dim('Every slot is taken.') : cards.length ? h('ul', { class: 'choices' }, cards.map(id => h('li', { key: id }, itemIcon(id, 32), h('div', null, h('strong', null, ITEMS[id].name), h('p', null, itemLines(id).slice(1).join(', '))), button('Set it', () => ctx.run(setCard(S, uid, id), 'card'))))) : dim(`No cards for ${SLOTS[it.slot].toLowerCase()} in your bag.`)];
}

/* ================================================================ Things in the world */

const CRAFTS = { cook: ['Cook', 'cooking', 'Cook a dish'], brew: ['Brew', 'alchemy', 'Brew a potion'], forge: ['Forge', 'smithing', 'Forge something'], build: ['Build', 'handiness', 'Build something'] };
const INDOOR_SHOPS = { smithy: 'smithy', store: 'store', tavern: 'tavern', bathhouse: 'bathhouse', library: 'library', chapel: 'chapel' };
const COUNTERS = new Set(['counter', 'stall', 'desk', 'altar']);

/** A counter sells what its keeper sells: whoever stands by it, or else the house it is in. */
function shopAt(S, o) {
  if (!COUNTERS.has(o.type)) return null;
  const near = Object.values(SHOPS).find(s => { const p = S.people[s.keeper]; return p.map === S.player.map && !S.party.includes(p.id) && !p.hidden && p.act !== 'sleep' && distance(p, { x: o.x + (o.w ?? 1) / 2, y: o.y + (o.h ?? 1) / 2 }) < 4; });
  return near ?? (o.type === (S.player.map === 'library' ? 'desk' : S.player.map === 'chapel' ? 'altar' : 'counter') ? SHOPS[INDOOR_SHOPS[S.player.map]] : null) ?? null;
}

/** What the page itself adds to a thing, besides the acts of daily life: [{ id, name, icon, go }]. */
function pageUses(ctx, o) {
  const S = ctx.game.S, list = [], sells = shopAt(S, o);
  if (sells) list.push({ id: 'shop', name: `Buy and sell: ${sells.name}`, icon: 'shop', go: () => ctx.swap('shop', { shop: sells.id }) });
  if (o.type === 'board') list.push({ id: 'board', name: 'Read what is pinned up', icon: 'quests', go: () => ctx.swap('board') });
  if (o.type === 'anvil') list.push({ id: 'smith', name: 'Refine gear and set cards', icon: 'sword', go: () => ctx.swap('smith') });
  if (o.type === 'portal-stone') list.push({ id: 'travel', name: 'Travel to another waystone', icon: 'map', go: () => ctx.swap('travel') });
  if (o.own !== undefined && TURNS.has(o.type)) list.push({ id: 'turn', name: 'Turn it', icon: 'turn', go: () => { const f = S.home.furniture[o.own]; f.dir = ((f.dir ?? 0) + 1) % 4; ctx.refresh(); } });
  if (o.own !== undefined) list.push({ id: 'away', name: 'Put it back in the bag', icon: 'bag', go: () => { putAway(S, o.own); ctx.close(); } });
  return list;
}
/** Fast enough to ask on every tap. */
export const hasUses = (ctx, o) => o.own !== undefined || o.type === 'board' || o.type === 'anvil' || o.type === 'portal-stone' || o.type === 'sign' || actionsFor(ctx.game.S, o).length > 0 || !!shopAt(ctx.game.S, o);

/** A thing with just one use is used at once; everything else asks. */
export function useThing(ctx, o) {
  if (o.type === 'sign') return ctx.open('sign', { text: o.text ?? 'The words have weathered away.' });
  const uses = pageUses(ctx, o), acts = actionsFor(ctx.game.S, o);
  if (!acts.length && uses.length === 1) return uses[0].go();
  const only = acts[0]?.id.split(':')[0];
  if (!uses.length && CRAFTS[only] && acts.every(a => a.id.startsWith(`${only}:`))) return ctx.open('craft', { kind: only, object: o });
  if (!uses.length && acts.length === 1 && acts[0].ok && acts[0].minutes <= 15) return ctx.run(startAct(ctx.game.S, acts[0].id, o));
  if (uses.length || acts.length) ctx.open('object', { object: o });
}
const NAMES = { 'tree-big': 'The old tree', 'fishing-spot': 'Fishing spot', 'hot-spring': 'Hot water', 'portal-stone': 'Waystone', crop: 'Field', dummy: 'Training dummy', tent: 'Tent' };
const nameOf = o => o.name ?? (o.item ? ITEMS[o.item].name : NAMES[o.type] ?? cap(o.type));
const long = m => (!m ? '' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${Math.round(m % 60)} min` : ''}` : `${Math.round(m)} min`);

function object(ctx, v) {
  const S = ctx.game.S, o = v.object, acts = actionsFor(S, o), uses = pageUses(ctx, o);
  const start = a => { const why = startAct(S, a.id, o); if (typeof why === 'string') return ctx.toast(why, 'bad'); ctx.close(); };
  const line = (key, name, note, act, off = null, icon = null) => h('button', { key, type: 'button', class: 'option', 'aria-disabled': off ? 'true' : null, onclick: () => (off ? ctx.toast(off, 'bad') : act()) }, icon ? glyph(icon, 20) : null, h('span', null, name), h('small', null, off ?? note));
  if (v.kind) {
    const inside = acts.filter(a => a.id.startsWith(`${v.kind}:`));
    return [button([glyph('back', 18), 'Back'], () => { v.kind = null; ctx.refresh(); }, { class: 'small' }), h('div', { class: 'options tall' }, inside.map(a => v.kind === 'join' ? line(a.id, CAREERS[a.id.slice(5)].name, CAREERS[a.id.slice(5)].text, () => start(a), a.why) : line(a.id, LIFE_SKILLS[a.id.slice(6)]?.name ?? a.name, `Level ${skillLevel(S, a.id.slice(6))}, ${long(a.minutes)}`, () => start(a), a.why)))];
  }
  const kinds = [...new Set(acts.map(a => a.id.split(':')).filter(p => p.length > 1 && p[0] !== 'plant').map(p => p[0]))];
  return [h('div', { class: 'options tall' },
    uses.map(u => line(u.id, u.name, '', u.go, null, u.icon)),
    acts.filter(a => !kinds.includes(a.id.split(':')[0])).map(a => line(a.id, a.name, long(a.minutes), () => start(a), a.why)),
    kinds.map(k => CRAFTS[k] ? line(k, CRAFTS[k][2], `${LIFE_SKILLS[CRAFTS[k][1]].name} level ${skillLevel(S, CRAFTS[k][1])}`, () => ctx.swap('craft', { kind: k, object: o })) : line(k, k === 'join' ? 'Look for a job' : 'Study from a book', k === 'join' ? 'Five careers' : 'Eight subjects', () => { v.kind = k; ctx.refresh(); })))];
}

function craft(ctx, v) {
  const S = ctx.game.S, [verb, skill] = CRAFTS[v.kind], acts = actionsFor(S, v.object).filter(a => a.id.startsWith(`${v.kind}:`)).map(a => ({ ...a, r: RECIPES.find(r => r.skill === skill && r.item === a.id.slice(v.kind.length + 1)) })).sort((a, b) => b.ok - a.ok || a.r.level - b.r.level), chosen = acts.find(a => a.id === v.id);
  return [dim(`${LIFE_SKILLS[skill].name} level ${skillLevel(S, skill)}. New recipes show up one level ahead.`),
    h('div', { class: 'split' }, h('ul', { class: 'goods', tabindex: 0, 'aria-label': 'Recipes' }, acts.map(a => h('li', { key: a.id }, h('button', { type: 'button', class: `${a === chosen ? 'on' : ''}${a.ok ? '' : ' cannot'}`, 'aria-pressed': String(a === chosen), onclick: () => { v.id = a.id; ctx.refresh(); } }, itemIcon(a.r.item, 32), h('span', null, `${ITEMS[a.r.item].name}${a.r.n > 1 ? ` (${a.r.n})` : ''}`, h('small', null, `Level ${a.r.level}`)), a.ok ? h('b', { class: 'ready' }, glyph('check', 18)) : null)))),
      h('section', { class: 'detail' }, chosen ? [h('h3', null, itemIcon(chosen.r.item, 36), ITEMS[chosen.r.item].name), itemLines(chosen.r.item).map(t => h('p', { class: 'does' }, t)), h('p', { class: 'story' }, ITEMS[chosen.r.item].text), h('p', { class: 'label' }, 'Takes'),
        h('ul', { class: 'needs-list' }, Object.entries(chosen.r.needs).map(([id, n]) => { const have = S.bag[id] ?? 0; return h('li', { key: id, class: have >= n ? 'met' : 'unmet' }, itemIcon(id, 24), `${ITEMS[id].name}: ${have} of ${n}`); })),
        button(`${verb} it (${long(chosen.minutes)})`, () => { const why = startAct(S, chosen.id, v.object); if (typeof why === 'string') return ctx.toast(why, 'bad'); ctx.close(); }, { class: 'main', off: chosen.why })] : dim('Choose a recipe.')))];
}

function board(ctx, v) {
  const S = ctx.game.S, all = Object.values(QUESTS), contracts = all.filter(q => q.repeat && questState(S, q.id) !== 'locked'), asks = all.filter(q => !q.repeat && questState(S, q.id) === 'open');
  return [
    h('h3', null, 'Contracts', h('small', null, 'paid here, as often as you like')),
    contracts.length ? h('ul', { class: 'quests' }, contracts.map(q => { const state = questState(S, q.id); return h('li', { key: q.id, class: state }, h('div', { class: 'body' }, h('strong', null, `${q.name.replace('Contract: ', '')}, level ${q.lv}`), h('p', null, q.text), reward(q), state === 'open' ? button('Take it', () => { acceptQuest(S, q.id); ctx.sound.play('page'); ctx.refresh(); }, { class: 'main' }) : state === 'ready' ? button('Collect the reward', () => { finishQuest(S, q.id); ctx.sound.play('quest'); ctx.toast(q.done, 'good'); ctx.refresh(); }, { class: 'main' }) : dim(goalText(S, q.id)))); })) : dim('No contracts for someone of your level yet. The first one comes at level 3.'),
    h('h3', null, 'People who could use a hand'), asks.length ? h('ul', { class: 'asks' }, asks.map(q => h('li', { key: q.id }, portrait(PEOPLE[q.giver].look, 36, { female: PEOPLE[q.giver].female }), h('span', null, h('strong', null, q.name), h('small', null, `${PEOPLE[q.giver].name}, ${PEOPLE[q.giver].role.toLowerCase()}. Level ${q.lv}`))))) : dim('Nobody, just now.'),
    v.job ? null : dim('Jobs are listed under "Look for a job".'),
  ];
}

const STONES = Object.values(MAPS).filter(m => m.objects.some(o => o.type === 'portal-stone'));
function travel(ctx) {
  const S = ctx.game.S;
  return [dim('Lay a hand on the stone and think of another one you have seen.'), h('div', { class: 'options tall' }, STONES.map(m => {
    const been = !!S.flags[`been:${m.id}`], here = m.id === S.player.map, stone = m.objects.find(o => o.type === 'portal-stone'), off = here ? 'You are here' : been ? hunted(S) : 'You have not been there yet';
    return h('button', { key: m.id, type: 'button', class: 'option', 'aria-disabled': off ? 'true' : null, onclick: () => { if (off) return ctx.toast(off); ctx.close(); ctx.sound.play('warp'); moveTo(S, m.id, stone.x + 0.5, stone.y + 1.5); } }, h('span', null, stone.name ?? m.name), h('small', null, off ?? (m.lv ? `Level ${m.lv[0]} to ${m.lv[1]}` : 'Safe')));
  }))];
}

const sign = (ctx, v) => [h('p', { class: 'signtext' }, v.text), row(button('Walk on', () => ctx.close(), { class: 'main' }))];

/* ================================================================ Choosing a class */

function classes(ctx, v) {
  const S = ctx.game.S, p = S.player, list = nextClasses(p), chosen = CLASSES[v.id] && list.includes(v.id) ? CLASSES[v.id] : null;
  const health = c => Math.floor(35 + c.hp[0] * 60 + c.hp[1] * (60 * 61 / 2 - 1)), spirit = c => c.sp[0] + c.sp[1] * 60;
  if (!list.length) return [dim('There is no new class to choose now.')];
  return [h('p', null, p.job === 'novice' ? 'This decides which weapons and skills you will have. At job level 40 each path splits in two.' : 'The last and greatest step. Everything you have learned stays with you.'), h('p', { class: 'dim' }, 'There is no way back, so take your time. Unspent skill points stay with you.'),
    h('div', { class: 'paths' }, list.map(id => {
      const c = CLASSES[id], best = Object.entries(c.plan.stats).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => STATS[s][1].toLowerCase()), first = c.plan.skills.slice(0, 4);
      return h('article', { key: id, class: `path${chosen === c ? ' on' : ''}` }, portrait({ ...p.look, ...c.look }, 92, { mood: 'happy' }), h('h3', null, c.name), h('p', null, c.text),
        h('dl', { class: 'facts' }, h('div', null, h('dt', null, 'Lives on'), h('dd', null, best.join(', '))), h('div', null, h('dt', null, 'Holds'), h('dd', null, c.weapons.filter(w => w !== 'fist').join(', '))), h('div', null, h('dt', null, 'At level 60'), h('dd', null, `${say(health(c))} HP, ${say(spirit(c))} SP`))),
        h('div', { class: 'wrap' }, first.map(s => h('span', { key: s, class: 'tag skilltag', 'data-tip': SKILLS[s].text(1) }, skillIcon(s, 20), SKILLS[s].name))),
        chosen === c ? row(button(`Become ${/^[aeiou]/i.test(c.name) ? 'an' : 'a'} ${c.name.toLowerCase()}`, () => { const why = changeClass(S, p, id); if (why) return ctx.toast(why, 'bad'); ctx.close(); ctx.banner(c.name, 'A new path begins. There are skills to learn.'); ctx.show('skills', { job: id, skill: null }); }, { class: 'main' }), button('Not yet', () => { v.id = null; ctx.refresh(); })) : button('Choose', () => { v.id = id; ctx.refresh(); }, { 'aria-label': `Choose ${c.name}` }));
    }))];
}

/* ================================================================ Menu */

export const CONTROLS = [['Walk', 'Tap or click the ground, drag, or W A S D and the arrows'], ['Talk, use, attack', 'Tap or click on it'], ['Everything a thing offers', 'Right click it'], ['Attack the nearest enemy', 'F (never a calm one)'], ['Hotbar', '1 to 0, or tap a slot'], ['Sit and rest', 'X'], ['Pause', 'Space'], ['Zoom', 'Wheel, or two fingers'], ['Close, or open the menu', 'Escape'], ['Panels', 'C character, K skills, B bag, L life, R people, J quests, M map, O companions']];
export const controlsList = () => h('dl', { class: 'controls' }, CONTROLS.map(([what, how]) => h('div', { key: what }, h('dt', null, what), h('dd', null, how))));

export function importBox(ctx, v) {
  const load = text => { try { ctx.game.importSave(text.trim()); } catch (error) { v.error = error instanceof SyntaxError ? 'That is not a Runehearth save. Check that you copied all of it.' : error.message; ctx.refresh(); } };
  return h('div', { class: 'import' }, h('label', { class: 'btn file' }, 'Choose a save file', h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', onchange: async e => { const file = e.target.files[0]; if (file) load(await file.text()); } })),
    h('label', null, 'or its text', h('textarea', { rows: 4, spellcheck: 'false', value: v.text ?? '', oninput: e => { v.text = e.target.value; v.error = null; ctx.refresh(); } })),
    v.error ? h('p', { class: 'risk', role: 'alert' }, v.error) : null, button('Load this save', () => load(v.text ?? ''), { class: 'main', off: v.text?.trim() ? null : 'Paste a save first' }));
}
export function volumes(ctx) {
  const level = ctx.sound.levels();
  return h('div', { class: 'volumes' }, [['music', 'Music'], ['effects', 'Effects']].map(([kind, name]) => h('label', { key: kind }, h('span', null, name), h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(level[kind] * 100), oninput: e => { ctx.sound.setVolume(kind, e.target.value / 100); if (kind === 'effects') ctx.sound.play('click'); ctx.refresh(); } }), h('b', null, `${Math.round(level[kind] * 100)}%`))),
    button([glyph(level.muted ? 'silent' : 'sound', 20), level.muted ? 'Sound is off' : 'Sound is on'], () => { ctx.sound.mute(!level.muted); ctx.refresh(); }, { 'aria-pressed': String(!level.muted) }));
}
function menu(ctx, v) {
  v.tab ??= 'game';
  const tab = { game: () => [
    row(button('Back to the game', () => ctx.close(), { class: 'main' }), button('Save now', () => ctx.game.save() && ctx.toast('Saved', 'good')), button('Save and quit to title', () => ctx.game.quit())),
    dim('The game saves by itself every 20 seconds and when you leave the page.'),
    h('h3', null, 'Take your save with you'), row(button('Download it', () => { const a = fileLink(ctx.game.exportSave(), `runehearth-${ctx.game.S.player.name.replace(/[^\w-]+/g, '_')}.json`); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }), button('Copy it', async () => { try { await navigator.clipboard.writeText(ctx.game.exportSave()); ctx.toast('Copied', 'good'); } catch { ctx.toast('This browser would not let the game copy. Download it instead.', 'bad'); } })),
    h('h3', null, 'Bring one in'), dim('It takes the place of the game you are playing now.'), importBox(ctx, v)],
  sound: () => [volumes(ctx)],
  controls: () => [controlsList(), dim(ctx.calm() ? 'Your system asks for less motion, so the windows and pictures here keep still.' : 'If you turn on "reduce motion" in your system, the windows here stop moving too.')] }[v.tab];
  return [h('div', { class: 'head' }, tabs([['game', 'Game'], ['sound', 'Sound'], ['controls', 'Controls']], v.tab, id => { v.tab = id; ctx.refresh(); })), ...tab()];
}
function fileLink(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  return a;
}

export const SCREENS = {
  talk: { title: v => `Talking with ${PEOPLE[v.who].name}`, draw: talk, size: 'wide', bare: true }, object: { title: v => nameOf(v.object), draw: object, size: 'small' }, shop: { title: v => SHOPS[v.shop].name, draw: shop, size: 'wide' },
  smith: { title: 'Refining and cards', draw: smith, size: 'wide' }, craft: { title: v => CRAFTS[v.kind][2], draw: craft, size: 'wide' }, board: { title: 'The board', draw: board, size: 'medium' }, travel: { title: 'Waystones', draw: travel, size: 'small' },
  sign: { title: 'The sign says', draw: sign, size: 'small' }, classes: { title: 'A new path', draw: classes, size: 'wide' }, menu: { title: 'Menu', draw: menu, size: 'medium' },
};

