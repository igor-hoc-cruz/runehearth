/** What stays on screen while playing: himself, his needs, his target, the clock, the hotbar, the news and the buttons. */
import { TURNS } from '../art.js';
import { actorById, alive, day, distance, hour } from '../state.js';
import { CLASSES } from '../data/classes.js';
import { ITEMS } from '../data/items.js';
import { MONSTERS } from '../data/monsters.js';
import { MAPS, PLACES } from '../data/maps.js';
import { PEOPLE } from '../data/people.js';
import { QUESTS } from '../data/quests.js';
import { SKILLS } from '../data/skills.js';
import { STATUS, derive, expFor, jobExpFor, nextClasses } from '../rules/combat.js';
import { NEEDS, mood, weekdayName } from '../rules/life.js';
import { SPOTS } from '../rules/social.js';
import { questCount, questState } from '../world.js';
import { bar, button, h, patch, say } from './dom.js';
import { glyph } from './glyphs.js';
import { drawMap } from './maps.js';
import { cap, clockText, effectName, effectText, itemIcon, left, monster, portrait, skillIcon, span } from './words.js';

export const BUTTONS = [['character', 'Character', 'C'], ['skills', 'Skills', 'K'], ['bag', 'Bag', 'B'], ['life', 'Life', 'L'], ['people', 'People', 'R'], ['quests', 'Quests', 'J'], ['map', 'Map', 'M'], ['party', 'Companions', 'O']];
export const needTone = v => (v < 15 ? 'awful' : v < 35 ? 'low' : 'fine');
const moodTone = v => (v >= 35 ? 'great' : v >= 12 ? 'good' : v > -12 ? 'fine' : v > -35 ? 'low' : 'awful');

export function createHud(ctx, root) {
  const { game } = ctx, regions = {};
  for (const name of ['status', 'target', 'corner', 'news', 'deck', 'dock']) root.append(regions[name] = Object.assign(document.createElement('div'), { className: `hud-${name}` }));
  regions.news.setAttribute('role', 'log');
  regions.news.setAttribute('aria-live', 'polite');
  regions.news.setAttribute('aria-label', 'What has happened');

  /** Name of the region: [seconds between looks, what to draw]. */
  const parts = { status: [0.12, status], target: [0.12, target], corner: [0.5, corner], news: [0.4, news], deck: [0.1, deck], dock: [0.6, dock] };
  const due = Object.fromEntries(Object.keys(parts).map((k, i) => [k, i * 0.02]));
  let mapDue = 0;
  const lines = [], peaks = [];
  let nextLine = 1, wide = false;

  /* ---------------------------------------------------------------- Himself */

  function status() {
    const S = game.S, p = S.player, d = derive(S, p), c = CLASSES[p.job], m = mood(S), exp = p.lv >= 99 ? 1 : p.exp / expFor(p.lv), jobExp = p.jobLv >= c.maxJob ? 1 : p.jobExp / jobExpFor(c.tier, p.jobLv);
    const face = !alive(p) ? 'sad' : m.value <= -35 ? 'sad' : m.value >= 35 ? 'happy' : 'neutral', points = p.statPoints > 0 || nextClasses(p).length > 0;
    return [
      h('div', { class: 'me win' },
        h('button', { class: `face${points ? ' news-dot' : ''}`, type: 'button', 'aria-label': `${p.name}, level ${p.lv} ${c.name}. Open character${points ? '. There are points to spend' : ''}`, onclick: () => ctx.toggle('character') }, portrait(p.look, 58, { mood: face })),
        h('div', { class: 'who' },
          h('div', { class: 'line' }, h('strong', null, p.name), h('span', null, h('i', null, `${c.name}, `), `level ${p.lv}`)),
          bar(p.hp / d.maxHp, `hp${p.hp < d.maxHp * 0.25 ? ' danger' : ''}`, 'Health', `${Math.max(0, Math.ceil(p.hp))} / ${d.maxHp}`),
          bar(p.sp / d.maxSp, 'sp', 'Spirit points', `${Math.floor(p.sp)} / ${d.maxSp}`),
          h('div', { class: 'thin', 'data-tip': `Level ${p.lv}: ${(exp * 100).toFixed(1)}% to the next. Job level ${p.jobLv}: ${(jobExp * 100).toFixed(1)}%.` }, bar(exp, 'exp', `Experience, level ${p.lv}`), bar(jobExp, 'jobexp', `Job experience, job level ${p.jobLv}`)))),
      h('div', { class: 'needs win' },
        h('button', { type: 'button', class: `mood ${moodTone(m.value)}`, onclick: () => ctx.show('life', { tab: 'needs' }), 'data-tip': m.moodlets.length ? m.moodlets.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 7).map(x => `${x.value > 0 ? '+' : ''}${x.value} ${x.name}`).join('\n') : 'Nothing much on his mind', 'aria-label': `Mood: ${m.name}, ${m.value}. Open life` }, m.name),
        Object.entries(NEEDS).map(([id, n]) => h('span', { key: id, class: `need ${needTone(S.life.needs[id])}`, 'data-tip': `${n.name}: ${Math.round(S.life.needs[id])} of 100`, role: 'meter', 'aria-label': n.name, 'aria-valuenow': Math.round(S.life.needs[id]), 'aria-valuemin': 0, 'aria-valuemax': 100 }, glyph(id, 18), h('i', null, h('b', { style: `transform:scaleY(${(S.life.needs[id] / 100).toFixed(2)})` }))))),
      p.effects.length ? h('div', { class: 'effects', 'aria-label': 'Effects on you' }, p.effects.map(e => h('span', { key: e.id, class: `effect${STATUS[e.id]?.bad ? ' bad' : ''}`, 'data-tip': effectText(e) }, effectName(e.id), e.until - S.clock < 1e6 ? h('small', null, ` ${span(e.until - S.clock)}`) : null))) : null,
      S.party.length ? h('div', { class: 'mates' }, S.party.map(id => {
        const a = S.people[id], b = derive(S, a);
        return h('button', { key: id, type: 'button', class: 'mate win', onclick: () => ctx.show('party', { who: id }), 'aria-label': `${a.name}, ${Math.ceil(a.hp)} of ${b.maxHp} health` }, portrait(a.look, 36, { female: a.female, mood: alive(a) ? 'neutral' : 'sad' }), h('span', null, h('b', null, alive(a) ? a.name : `${a.name} is down`), bar(a.hp / b.maxHp, 'hp', `${a.name}'s health`), bar(a.sp / Math.max(1, b.maxSp), 'sp', `${a.name}'s spirit`)));
      })) : null,
    ];
  }

  /* ---------------------------------------------------------------- The one he looks at */

  /** What he fights, else whatever is after him. */
  function foe() {
    const S = game.S, mine = S.player.target && actorById(S, S.player.target);
    if (mine?.kind === 'mob' && alive(mine)) return mine;
    return S.mobs.filter(m => alive(m) && m.target === 'player').sort((a, b) => distance(a, S.player) - distance(b, S.player))[0];
  }
  function target() {
    const S = game.S, m = foe();
    if (!m) return [];
    const kind = MONSTERS[m.type], d = derive(S, m);
    const [mark, words] = kind.mood === 'feral' ? ['feral', 'Feral: attacks on sight'] : m.angry || m.target ? ['angry', 'Provoked: it is fighting back'] : ['calm', 'Calm: harmless unless attacked'];
    return [h('div', { class: `foe win ${mark}`, role: 'group', 'aria-label': `Target: ${m.name}` },
      monster(kind, 52),
      h('div', { class: 'who' },
        h('div', { class: 'line' }, h('strong', null, `${m.name}${kind.boss ? ' (great beast)' : ''}`), h('span', null, `Level ${m.lv}`)),
        bar(m.hp / d.maxHp, 'hp', `${m.name}'s health`, `${say(Math.max(0, Math.ceil(m.hp)))} / ${say(d.maxHp)}`),
        h('div', { class: 'line small' }, h('span', { class: `mark ${mark}` }, words), h('span', null, `${cap(d.armour.element)} ${d.armour.lv}, ${kind.size} ${kind.race}`)),
        m.effects.length ? h('div', { class: 'line small' }, m.effects.map(e => effectName(e.id)).join(', ')) : null))];
  }

  /* ---------------------------------------------------------------- Clock, map, quests */

  function corner() {
    const S = game.S, t = hour(S), dark = t >= 20 || t < 6, d = derive(S, S.player), heavy = d.weight / d.maxWeight, speeds = [['pause', 0, 'Pause'], ['play', 1, 'Normal speed'], ['fast', 2, 'Double speed'], ['faster', 4, 'Four times the speed']];
    return [
      h('div', { class: 'time win' },
        h('span', { class: 'clock', 'data-tip': `${weekdayName(S)}, day ${day(S)}` }, glyph(dark ? 'moon' : 'sun', 18), h('b', null, clockText(S)), h('small', null, `${weekdayName(S).slice(0, 3)} ${day(S)}`)),
        h('span', { class: 'speeds', role: 'group', 'aria-label': 'Speed of time' }, speeds.map(([icon, n, name]) => { const on = n ? !game.paused && game.speed === n : game.paused; return h('button', { key: icon, type: 'button', class: 'mini', 'aria-pressed': String(on), 'aria-label': name, 'data-tip': n ? name : 'Pause (Space)', onclick: () => { n ? game.setSpeed(n) : game.setPaused(!game.paused); ctx.refresh(); } }, glyph(icon, 18)); })),
        h('span', { class: 'coins', 'aria-label': `${S.coins} coins` }, glyph('coin', 18), h('b', null, say(S.coins)))),
      heavy > 0.5 ? h('button', { type: 'button', class: `heavy win${heavy > 0.9 ? ' bad' : ''}`, onclick: () => ctx.show('bag'), 'data-tip': 'Over 90% he can no longer fight or use skills.' }, glyph('weight', 18), `${Math.round(heavy * 100)}% loaded${heavy > 0.9 ? ', too heavy to fight well' : ''}`) : null,
      h('button', { type: 'button', class: 'minimap win', 'aria-label': `Map of ${MAPS[S.player.map].name}. Open the map`, onclick: () => ctx.toggle('map') }, h('canvas', { width: 296, height: 224, style: 'width:148px;height:112px', 'aria-hidden': 'true' }), h('span', null, MAPS[S.player.map].name)),
      tracker(S),
    ];
  }
  function tracker(S) {
    const mine = trackedQuests(S), { date, plan, wedding, invite } = S.social.town, promises = [];
    if (date) promises.push(date.since ? `With ${PEOPLE[date.who].name} until ${at(S, date.until)}` : `${PEOPLE[date.who].name} is waiting: ${SPOTS[date.spot].name}, ${MAPS[PLACES[date.place].map].name}, by ${at(S, date.by)}`);
    if (plan) promises.push(`Date with ${PEOPLE[plan.who].name}, ${at(S, plan.at)}: ${SPOTS[plan.spot].name}`);
    if (invite && !date) promises.push(`${PEOPLE[invite.who].name} is asking you out. Go and say yes, or don't.`);
    if (wedding) promises.push(`Your wedding, ${at(S, wedding.at)} at the chapel`);
    if (!mine.length && !promises.length) return null;
    return h('div', { class: 'tracker win' },
      promises.map(t => h('button', { key: t, type: 'button', class: 'promise', onclick: () => ctx.show('map') }, glyph('heart', 16), h('span', null, t))),
      mine.map(id => { const ready = questState(S, id) === 'ready'; return h('button', { key: id, type: 'button', class: ready ? 'ready' : '', onclick: () => ctx.show('quests', { id }) }, h('b', null, QUESTS[id].name), h('span', null, ready ? `Report to ${PEOPLE[QUESTS[id].giver].name}` : goalText(S, id))); }));
  }

  /** About forty cells around him. */
  function minimap() {
    const canvas = regions.corner.querySelector('.minimap canvas');
    if (!canvas || !canvas.offsetParent) return;
    const S = game.S, map = MAPS[S.player.map], W = 148, H = 112, k = Math.max(3.2, Math.min(7, Math.min(W / map.w, H / map.h)));
    const fit = (p, view, size) => (size <= view ? (size - view) / 2 : Math.max(0, Math.min(size - view, p - view / 2)));
    drawMap(canvas, S, { x: fit(S.player.x, W / k, map.w), y: fit(S.player.y, H / k, map.h), k });
  }

  /* ---------------------------------------------------------------- News */

  function news() {
    const now = performance.now(), shown = wide ? lines : lines.slice(-5);
    return [
      lines.length ? h('button', { key: 'more', type: 'button', class: 'more mini', 'aria-expanded': String(wide), 'aria-label': wide ? 'Show less of the log' : 'Show more of the log', onclick: () => { wide = !wide; ctx.refresh(); requestAnimationFrame(() => { const list = regions.news.querySelector('.lines'); if (list) list.scrollTop = 1e6; }); } }, glyph('sheet', 18)) : null,
      h('div', { key: 'lines', class: `lines${wide ? ' wide' : ''}`, tabindex: wide ? 0 : null }, shown.map(l => h('p', { key: l.id, class: `${l.tone}${!wide && now - l.at > 9000 ? ' old' : ''}` }, l.who ? h('b', null, `${l.who}: `) : null, l.n > 1 ? `${l.text} (${l.n})` : l.text))),
    ];
  }
  function add(text, tone = 'plain', who = null) {
    const last = lines.at(-1);
    if (last && last.text === text && last.who === who) { last.n++; last.at = performance.now(); } else lines.push({ id: nextLine++, text, tone, who, n: 1, at: performance.now() });
    if (lines.length > 60) lines.shift();
    due.news = 0;
  }

  /* ---------------------------------------------------------------- Hotbar */

  function deck() {
    const S = game.S, p = S.player, act = S.life.act, cast = p.cast, bars = [];
    if (cast) bars.push(h('div', { key: 'cast', class: 'doing' }, bar((S.clock - cast.start) / Math.max(0.01, cast.end - cast.start), 'work', 'Casting', SKILLS[cast.skill].name)));
    else if (act) bars.push(h('div', { key: 'act', class: 'doing' }, bar((S.clock - act.start) / Math.max(1, act.until - act.start), 'work', act.name, `${act.name}, ${left(act.until - S.clock)} left`), button('Stop', () => { game.order({ do: 'stop' }); ctx.refresh(); }, { class: 'small' })));
    if (game.aim) bars.push(h('p', { key: 'aim', class: 'aim win' }, game.aim.skill ? `${SKILLS[game.aim.skill].name}: choose ${{ ground: 'a place', friend: 'a friend' }[SKILLS[game.aim.skill].target] ?? 'a target'}` : `Choose where to put the ${ITEMS[game.aim.furniture].name}`, TURNS.has(ITEMS[game.aim.furniture]?.object) ? button('Turn', () => { game.setAim({ ...game.aim, dir: ((game.aim.dir ?? 0) + 1) % 4 }); ctx.refresh(); }, { class: 'small' }) : null, button('Cancel', () => { game.setAim(null); ctx.refresh(); }, { class: 'small' })));
    return [...bars, h('div', { class: 'hotbar win', role: 'group', 'aria-label': 'Hotbar' }, ctx.hotbar().map((s, i) => slotButton(S, s, i)))];
  }
  function slotButton(S, s, i) {
    const p = S.player, key = (i + 1) % 10;
    if (!s) return h('button', { key: i, type: 'button', class: 'slot empty', 'data-slot': i, 'aria-label': `Slot ${key}, empty`, 'data-tip': 'Drag a skill or a potion here', onclick: () => ctx.toast('Choose something from Skills or the Bag, then "Put on hotbar"') }, h('kbd', null, key));
    let name, sub = null, off = false, wait = 0;
    if (s.item) { const n = S.bag[s.item] ?? 0; name = ITEMS[s.item].name; sub = n; off = !n; } else {
      const k = SKILLS[s.skill], lv = p.skills[s.skill] ?? 0, cost = k.sp(Math.max(1, lv));
      name = `${k.name} ${lv}`;
      sub = Math.ceil(cost) || null;
      off = !lv || cost > p.sp;
      wait = Math.max(0, (p.cooldowns[s.skill] ?? 0) - S.clock, (p.cooldowns.any ?? 0) - S.clock);
    }
    // The sweep starts full at whatever the wait was when it began.
    if (wait <= 0) peaks[i] = 0; else if (wait > (peaks[i] ?? 0)) peaks[i] = wait;
    return h('button', { key: i, type: 'button', class: `slot${off ? ' off' : ''}${game.aim?.skill && game.aim.skill === s.skill ? ' aiming' : ''}`, 'data-slot': i, 'data-drag': JSON.stringify({ ...s, from: i }), 'aria-label': `Slot ${key}: ${name}${s.skill && sub ? `, ${sub} SP` : s.item ? `, ${sub} left` : ''}`, 'data-tip': s.skill ? `${name}${sub ? `\n${sub} SP` : ''}\n${SKILLS[s.skill].text(Math.max(1, p.skills[s.skill] ?? 1))}` : `${name}\n${ITEMS[s.item].text}`, onclick: () => { game.castSlot(ctx.hotbar()[i]); ctx.refresh(); } },
      s.skill ? skillIcon(s.skill, 34) : itemIcon(s.item, 34), h('kbd', null, key), sub !== null ? h('small', { class: s.skill ? 'cost' : 'left' }, sub) : null,
      wait > 0 ? h('i', { class: 'sweep', style: `--w:${(wait / peaks[i]).toFixed(3)}` }) : null);
  }

  function dock() {
    const S = game.S, p = S.player, dots = { character: p.statPoints > 0 || nextClasses(p).length > 0, skills: p.skillPoints > 0, quests: Object.keys(S.quests).some(id => questState(S, id) === 'ready') };
    return [h('nav', { class: 'buttons win', 'aria-label': 'Panels' },
      BUTTONS.map(([id, name, key]) => h('button', { key: id, type: 'button', class: `tool${dots[id] ? ' news-dot' : ''}`, 'aria-pressed': String(ctx.isOpen(id)), 'aria-label': `${name}${dots[id] ? ', something new' : ''}`, 'aria-keyshortcuts': key, 'data-tip': `${name} (${key})`, onclick: () => ctx.toggle(id) }, glyph(id, 24), h('kbd', null, key))),
      h('button', { key: 'menu', type: 'button', class: 'tool', 'aria-label': 'Menu', 'data-tip': 'Menu (Esc)', onclick: () => ctx.open('menu') }, glyph('menu', 24)))];
  }

  /* ---------------------------------------------------------------- */

  function draw(name) { patch(regions[name], parts[name][1]().filter(Boolean)); }
  return {
    add, foe,
    clear() { lines.length = 0; peaks.length = 0; },
    all() { for (const name in parts) draw(name); minimap(); },
    /** Each part looks again at its own pace; nothing here needs to be right to the frame. */
    step(dt) {
      for (const name in parts) if ((due[name] -= dt) <= 0) { due[name] = parts[name][0]; draw(name); }
      if ((mapDue -= dt) <= 0) { mapDue = 0.25; minimap(); }
    },
  };
}

/* ---------------------------------------------------------------- Quests in a line, also used by the quest panel */

const at = (S, clock) => { const m = 480 + clock, d = Math.floor(m / 1440) + 1 - day(S), t = `${String(Math.floor(m % 1440 / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`; return d > 0 ? `tomorrow at ${t}` : t; };

export function goalText(S, id) {
  const { goal } = QUESTS[id], n = questCount(S, id);
  if (goal.kill) return `${MONSTERS[goal.kill].name}: ${n} of ${goal.n}`;
  if (goal.bring) return `${ITEMS[goal.bring].name}: ${n} of ${goal.n}`;
  if (goal.befriend) return `Friendship with ${PEOPLE[goal.befriend].name}: ${n} of ${goal.n}`;
  return `Go to ${MAPS[goal.reach].name}`;
}
/** Up to three: the ones he chose, else the newest. */
export function trackedQuests(S) {
  const open = Object.keys(S.quests).filter(id => !S.quests[id].done && QUESTS[id]), chosen = (S.flags.tracked ?? []).filter(id => open.includes(id));
  return chosen.length ? chosen.slice(0, 3) : open.slice(-3);
}
