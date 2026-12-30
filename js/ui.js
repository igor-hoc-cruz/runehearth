/**
 * Every screen of the game. The drawing of each lives in js/ui/; this file opens and closes them, keeps the
 * keyboard where it belongs, and passes on what has happened.
 */
import { alive, day, distance } from './state.js';
import { ITEMS } from './data/items.js';
import { MAPS } from './data/maps.js';
import { PEOPLE } from './data/people.js';
import { SKILLS } from './data/skills.js';
import { nextClasses } from './rules/combat.js';
import { place } from './world.js';
import { button, calm, h, patch } from './ui/dom.js';
import { glyph } from './ui/glyphs.js';
import { createHud } from './ui/hud.js';
import { PANELS } from './ui/panels.js';
import { SCREENS, beginTalk, hasUses, useThing } from './ui/screens.js';
import { drawCreate, drawTitle, someone } from './ui/title.js';

const fill = (host, list) => patch(host, h('x', null, list).kids);
const FOCUSABLE = 'button, input, textarea, select, a[href], [tabindex="0"]';

export function createUi(game) {
  const root = document.getElementById('ui'), { sound } = game;
  const part = (name, tag = 'div') => root.appendChild(Object.assign(document.createElement(tag), { id: name }));
  const hudBox = part('hud'), panelBox = part('panels'), hintBox = part('hint'), front = part('front'), screenBox = part('screens'), fadeBox = part('fade'), banner = part('banner'), toastBox = part('toasts'), tip = part('tip');
  toastBox.setAttribute('role', 'status');
  banner.setAttribute('role', 'status');
  tip.setAttribute('role', 'tooltip');
  fadeBox.hidden = tip.hidden = hudBox.hidden = hintBox.hidden = true;
  paper();

  let mode = 'title', title = { view: 'home' }, man = null, fading = null, slow = 0, panelDue = 0, hint = null;
  let views = {}, open = [];             // open panels, oldest first: { id, el, body }
  const stack = [];                      // screens that hold the world, the top one last
  const small = () => innerWidth < 700 || innerHeight < 480;

  /* ---------------------------------------------------------------- What the drawings may do */

  const ctx = {
    game, sound, small, calm,
    refresh, toast, toggle, show, open: openScreen, close: closeScreen,
    swap(id, v) { closeScreen(); openScreen(id, v); },
    closePanels() { while (open.length) closePanel(open[0]); },
    isOpen: id => open.some(p => p.id === id),
    /** Answers from the rules are null, or the reason it can't be done. */
    run(why, noise) { if (typeof why === 'string') { sound.play('no'); toast(why, 'bad'); } else if (noise) sound.play(noise); refresh(); },
    hotbar: () => (game.S.flags.hotbar ??= Array(10).fill(null)),
    setSlot(i, thing) { const bar = ctx.hotbar(); if (thing) bar.forEach((s, k) => { if (s && s.skill === thing.skill && s.item === thing.item) bar[k] = null; }); bar[i] = thing; sound.play('click'); refresh(); },
    learned: suggest,
    room: () => { const body = open.find(p => p.id === 'map')?.body; return { w: (body?.clientWidth ?? 360) - 28, h: Math.max(180, innerHeight - (small() ? 210 : 390)) }; },
    fade, banner: announce, toTitle, focusFirst: () => front.querySelector('.front .btn, .front button')?.focus({ focusVisible: false }),
    create() { mode = 'create'; man = someone(); refresh(); front.querySelector('input')?.focus({ focusVisible: false }); },
  };
  button.refuse = why => { sound.play('no'); toast(why, 'bad'); };
  const hud = createHud(ctx, hudBox);

  /** Everything at once: after the player has done something. */
  function refresh() {
    if (mode === 'title') return fill(front, drawTitle(ctx, title));
    if (mode === 'create') return fill(front, drawCreate(ctx, man));
    if (!game.S) return;
    hud.all();
    for (const p of open) drawPanel(p);
    for (const s of stack) drawScreen(s);
  }

  /* ---------------------------------------------------------------- Panels: the world goes on */

  function drawPanel(p) { fill(p.body, PANELS[p.id].draw(ctx, views[p.id] ??= {})); }
  function show(id, v = {}) {
    Object.assign(views[id] ??= {}, v);
    let p = open.find(x => x.id === id);
    if (p) return drawPanel(p);
    while (open.length >= (innerWidth >= 1500 ? 2 : 1)) closePanel(open[0], false);
    const el = document.createElement('section'), body = document.createElement('div'), top = document.createElement('header');
    p = { id, el, body, back: document.activeElement };
    el.className = `panel window ${id}`;
    el.setAttribute('aria-label', PANELS[id].title);
    body.className = 'body';
    fill(top, [h('h2', null, PANELS[id].title), button(glyph('close', 20), () => closePanel(p), { class: 'close', 'aria-label': `Close ${PANELS[id].title.toLowerCase()}` })]);
    el.append(top, body);
    panelBox.append(el);
    open.push(p);
    document.body.classList.add('with-panel');
    drawPanel(p);
    hud.all();
    sound.play('open');
  }
  function closePanel(p, back = true) {
    const inside = p.el.contains(document.activeElement);
    open = open.filter(x => x !== p);
    p.el.remove();
    document.body.classList.toggle('with-panel', open.length > 0);
    if (inside && back && p.back?.isConnected) p.back.focus({ preventScroll: true });
    if (game.S) hud.all();
  }
  function toggle(id) {
    if (mode !== 'play' || stack.length || fading) return;
    const p = open.find(x => x.id === id);
    if (p) { closePanel(p); sound.play('close'); } else show(id);
  }

  /* ---------------------------------------------------------------- Screens: the world holds still */

  function drawScreen(s) {
    const it = SCREENS[s.id], name = typeof it.title === 'function' ? it.title(s.v) : it.title;
    s.el.setAttribute('aria-label', name);
    fill(s.top, [h('h2', null, name), button(glyph('close', 20), () => closeScreen(), { class: 'close', 'aria-label': 'Close' })]);
    fill(s.body, it.draw(ctx, s.v));
  }
  function openScreen(id, v = {}) {
    const el = document.createElement('div'), top = document.createElement('header'), body = document.createElement('div'), s = { id, v, el, top, body, back: document.activeElement };
    el.className = `screen window ${SCREENS[id].size} ${id}`;
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    body.className = 'body';
    el.append(top, body);
    stack.at(-1)?.el.setAttribute('inert', '');
    stack.push(s);
    screenBox.append(el);
    settle();
    drawScreen(s);
    el.focus({ preventScroll: true });
    sound.play(id === 'talk' ? 'greet' : 'open');
  }
  function closeScreen() {
    const s = stack.pop();
    if (!s) return;
    s.el.remove();
    stack.at(-1)?.el.removeAttribute('inert');
    settle();
    if (s.back?.isConnected) s.back.focus({ preventScroll: true });
    if (game.S) refresh();
  }
  /** Whatever lies under a holding screen can't be reached. */
  function settle() {
    const held = stack.length > 0;
    screenBox.classList.toggle('on', held);
    hudBox.inert = panelBox.inert = hintBox.inert = held;
  }

  /* ---------------------------------------------------------------- Title and play */

  function clear() {
    while (stack.length) { stack.pop().el.remove(); }
    while (open.length) closePanel(open[0], false);
    settle();
    views = {};
    hud.clear();
    hint = null;
    hintBox.hidden = true;
    toastBox.replaceChildren();
    endFade();
  }
  function toTitle() {
    mode = 'title';
    title = { view: 'home' };
    clear();
    hudBox.hidden = true;
    front.hidden = false;
    sound.scene('title');
    refresh();
    ctx.focusFirst();
  }
  function play() {
    mode = 'play';
    clear();
    front.hidden = true;
    fill(front, []);
    hudBox.hidden = false;
    document.activeElement?.blur();
    const S = game.S;
    S.flags.hints ??= {};
    suggest();
    hud.add(S.clock < 5 ? `Welcome home, ${S.player.name}. The town is just outside the door.` : `Welcome back, ${S.player.name}. It is day ${day(S)}.`, 'good');
    refresh();
  }

  /* ---------------------------------------------------------------- Short words */

  function toast(text, tone = 'plain') {
    const el = document.createElement('p');
    el.className = `toast ${tone}`;
    el.textContent = text;
    if (toastBox.lastChild?.textContent === text) toastBox.lastChild.remove();
    while (toastBox.children.length > 2) toastBox.firstChild.remove();
    toastBox.append(el);
    setTimeout(() => el.classList.add('gone'), 3200);
    setTimeout(() => el.remove(), 3500);
  }
  let bannerEnd = 0;
  function announce(name, text) {
    fill(banner, [h('strong', null, name), text ? h('span', null, text) : null]);
    banner.classList.add('on');
    clearTimeout(bannerEnd);
    bannerEnd = setTimeout(() => banner.classList.remove('on'), 3400);
  }
  /** The light goes out for a moment, with one line of text. A tap ends it early. */
  function fade(text) {
    clearTimeout(fading?.end);
    fading = { back: document.activeElement, end: setTimeout(endFade, 5200) };
    fadeBox.hidden = false;
    fill(fadeBox, [h('p', { key: text, role: 'status' }, text), h('button', { type: 'button', class: 'btn', onclick: endFade }, 'Go on')]);
    fadeBox.querySelector('button').focus({ focusVisible: false });
    sound.scene('romance', 14);
  }
  function endFade() {
    if (!fading) return;
    clearTimeout(fading.end);
    fadeBox.hidden = true;
    if (fading.back?.isConnected) fading.back.focus({ preventScroll: true });
    fading = null;
  }

  /* ---------------------------------------------------------------- First steps */

  const near = (S, d) => Object.values(S.people).some(p => p.map === S.player.map && !p.hidden && distance(p, S.player) < d);
  const HINTS = [
    ['walk', () => true, () => (small() ? 'Tap the ground to walk there, or hold and drag to lead him along.' : 'Click the ground to walk there. W\u00a0A\u00a0S\u00a0D and the arrow keys work too.')],
    ['stats', S => S.player.statPoints >= 20, () => 'You have points to spend. Open Character and grow stronger before you fight: without them, even a rabbit wins.'],
    ['door', S => S.player.map === 'home' && S.clock > 14, () => 'The door is at the bottom of the room. The town square is right outside.'],
    ['talk', S => S.player.map !== 'home' && near(S, 9), () => 'Tap a person to walk over and talk. Every friendship starts with a hello.'],
    ['things', S => S.player.map === 'home' && S.clock > 40, () => 'Things can be used: tap the bed, the stove or the bath to see what they offer.'],
    ['fight', S => S.mobs.some(m => alive(m) && distance(m, S.player) < 10), () => 'Red names are feral: they attack on sight. Yellow ones are calm and leave you alone unless you strike first. Tap a monster to fight it.'],
    ['level', S => S.player.lv >= 2 && S.player.statPoints > 0, () => 'You have grown stronger. Open Character and spend your points.'],
    ['points', S => S.player.skillPoints > 0, () => 'You have a skill point. Open Skills to learn something new.'],
    ['needs', S => Object.values(S.life.needs).some(v => v < 30), () => 'One of your needs is low. Needs shape your mood, and a good mood makes everything go better.'],
    ['class', S => nextClasses(S.player).length > 0, () => 'You are ready for a class. Open Character to choose your path.'],
  ];
  function hints(S) {
    const seen = S.flags.hints;
    if (hint) { if (performance.now() > hint.end) endHint(); return; }
    const next = HINTS.find(([id, when]) => !seen[id] && when(S));
    if (!next) return;
    seen[next[0]] = 1;
    hint = { end: performance.now() + 16000 };
    hintBox.hidden = false;
    fill(hintBox, [h('p', { role: 'status' }, next[2]()), button('Got it', endHint, { class: 'small' })]);
  }
  function endHint() { hint = null; hintBox.hidden = true; }

  /** New skills and the first healing thing find their own way to the hotbar, once. */
  function suggest() {
    const S = game.S, bar = ctx.hotbar(), offered = (S.flags.offered ??= []);
    const put = (key, thing, last) => { if (offered.includes(key)) return; offered.push(key); const i = last ? bar.findLastIndex(s => !s) : bar.indexOf(null); if (i >= 0 && !bar.some(s => s && s.skill === thing.skill && s.item === thing.item)) bar[i] = thing; };
    for (const id in S.player.skills) if (S.player.skills[id] && SKILLS[id].type !== 'passive') put(id, { skill: id });
    if (!offered.includes('heals')) { const id = Object.keys(S.bag).find(i => ITEMS[i]?.use?.hp && ITEMS[i].kind === 'use'); if (id) put('heals', { item: id }, true); }
  }

  /* ---------------------------------------------------------------- Every frame */

  const nameOf = (S, id) => (id === 'player' ? S.player.name : PEOPLE[id]?.name);
  /** What screens do in answer has events of its own, so it waits until this frame's are cleared away. */
  const after = act => queueMicrotask(() => { if (mode === 'play' && !holds()) act(); });

  function react(S, e) {
    if (e.t === 'note') { hud.add(e.text, e.tone); if (stack.length && !fading) toast(e.text, e.tone); }
    else if (e.t === 'say') { if (e.who !== 'player') hud.add(e.text, 'said', nameOf(S, e.who)); }
    else if (e.t === 'pickup') hud.add(`${ITEMS[e.item].name}${e.n > 1 ? ` x${e.n}` : ''}`, 'got');
    else if (e.t === 'level' && e.who === 'player') announce(`Level ${S.player.lv}`, 'You have new stat points to spend.');
    else if (e.t === 'job' && e.who === 'player') announce(`Job level ${S.player.jobLv}`, S.player.skillPoints ? 'You have a skill point to spend.' : '');
    else if ((e.t === 'level' || e.t === 'job') && S.party.includes(e.who)) hud.add(`${nameOf(S, e.who)} has grown stronger`, 'good');
    else if (e.t === 'die' && e.at === 'player') announce('You have fallen', 'The world goes dark for a while.');
    else if (e.t === 'map') { const m = MAPS[e.map]; announce(m.name, m.lv ? `Monsters of level ${m.lv[0]} to ${m.lv[1]}` : ''); }
    else if (e.t === 'meet') after(() => openScreen('talk', beginTalk(S, e.who)));
    else if (e.t === 'object') after(() => useThing(ctx, e.object));
  }

  function frame(events, dt) {
    const S = game.S;
    if (mode !== 'play' || !S) return;
    for (const e of events) react(S, e);
    if (stack.length) return;
    hud.step(dt);
    if ((panelDue -= dt) <= 0) { panelDue = 0.3; for (const p of open) drawPanel(p); }
    if ((slow -= dt) <= 0) { slow = 1; hints(S); suggest(); }
  }

  const holds = () => mode !== 'play' || stack.length > 0 || !!fading;

  function escape() {
    if (fading) endFade();
    else if (mode === 'create') toTitle();
    else if (mode === 'title') { title = { view: 'home' }; refresh(); ctx.focusFirst(); }
    else if (stack.length) { closeScreen(); sound.play('close'); }
    else if (open.length) { closePanel(open.at(-1)); sound.play('close'); }
    else openScreen('menu');
  }

  /* ---------------------------------------------------------------- Keyboard */

  document.addEventListener('keydown', e => {
    sound.unlock();
    // main.js handles Escape while playing, but not from inside a text field or before a game has begun.
    if (e.key === 'Escape' && (!game.S || e.target.matches?.('input, textarea, select'))) { e.preventDefault(); e.stopPropagation(); return escape(); }
    if (e.key !== 'Tab') return;
    const box = fading ? fadeBox : stack.at(-1)?.el ?? (mode === 'play' ? null : front);
    if (!box) return;
    const all = [...box.querySelectorAll(FOCUSABLE)].filter(x => x.tabIndex >= 0 && x.offsetParent), at = all.indexOf(document.activeElement);
    if (!all.length || (at > 0 && at < all.length - 1) || (at === 0 && !e.shiftKey && all.length > 1) || (at === all.length - 1 && e.shiftKey && at > 0)) return;
    e.preventDefault();
    all.at(e.shiftKey ? -1 : 0).focus();
  });
  document.addEventListener('pointerdown', () => sound.unlock());
  // A button pressed with the mouse gives the keyboard back to the game, or Space would press it again.
  document.addEventListener('click', e => { if (e.detail > 0 && !stack.length && mode === 'play' && e.target.closest?.('#hud, #panels') && !e.target.matches('input')) e.target.closest('button')?.blur(); });

  /* ---------------------------------------------------------------- Explanations on hover, focus or a tap */

  let tipFor = null, tipSoon = 0, tipLast = 0;
  function showTip(el) {
    tipFor = el;
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const b = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), above = b.top - t.height - 8;
    tip.style.transform = `translate(${Math.round(Math.max(6, Math.min(innerWidth - t.width - 6, b.left + b.width / 2 - t.width / 2)))}px, ${Math.round(above > 6 ? above : Math.min(innerHeight - t.height - 6, b.bottom + 8))}px)`;
  }
  function hideTip() { clearTimeout(tipSoon); if (tipFor) tipLast = performance.now(); tipFor = null; tip.hidden = true; }
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest?.('[data-tip]');
    if (el === tipFor) return;
    hideTip();
    if (el) tipSoon = setTimeout(() => el.isConnected && showTip(el), performance.now() - tipLast < 250 ? 0 : 380);
  });
  document.addEventListener('focusin', e => { hideTip(); if (e.target.matches?.('[data-tip]:focus-visible')) showTip(e.target); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('click', e => { const el = e.pointerType === 'touch' && e.target.closest?.('[data-tip]'); if (el && !el.closest('button')) { showTip(el); setTimeout(() => tipFor === el && hideTip(), 3500); } });
  setInterval(() => { if (tipFor && !tipFor.isConnected) hideTip(); else if (tipFor && tip.textContent !== tipFor.dataset.tip) showTip(tipFor); }, 400);

  /* ---------------------------------------------------------------- Dragging to the hotbar, with a mouse */

  let drag = null;
  document.addEventListener('pointerdown', e => {
    const el = e.pointerType === 'mouse' && e.button === 0 && e.target.closest?.('[data-drag]');
    if (el) drag = { el, thing: JSON.parse(el.dataset.drag), x: e.clientX, y: e.clientY, ghost: null };
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const from = drag.el.querySelector('canvas');
      drag.ghost = Object.assign(document.createElement('canvas'), { id: 'ghost', width: from.width, height: from.height });
      drag.ghost.getContext('2d').drawImage(from, 0, 0);
      document.body.append(drag.ghost);
      hideTip();
    }
    drag.ghost.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 20}px)`;
  });
  document.addEventListener('pointerup', e => {
    if (!drag) return;
    const { ghost, thing: { from, ...thing } } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    // The click that ends a drag must not press what it ends on.
    const swallow = click => { click.stopPropagation(); click.preventDefault(); };
    addEventListener('click', swallow, true);
    setTimeout(() => removeEventListener('click', swallow, true), 0);
    const slot = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]'), to = slot && +slot.dataset.slot;
    if (slot) { const there = ctx.hotbar()[to]; ctx.setSlot(to, thing); if (from !== undefined && from !== to) ctx.setSlot(from, there); } else if (from !== undefined) ctx.setSlot(from, null);
  });

  /* ---------------------------------------------------------------- */

  let resized = 0;
  addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(refresh, 120); });

  return {
    title: toTitle, play, frame, holds, toggle, escape, toast,
    openSelf: () => toggle('character'),
    slot: i => ctx.hotbar()[i],
    hasActions: object => hasUses(ctx, object),
    placeFurniture({ furniture, dir = 0 }, x, y) {
      const S = game.S, why = place(S, furniture, x, y, dir);
      if (typeof why === 'string') { sound.play('no'); return toast(why, 'bad'); }
      sound.play('put');
      if (!S.bag[furniture]) game.setAim(null);
      refresh();
    },
  };
}

/** Paper and wood get a faint grain, made here so there is nothing to load. */
function paper() {
  for (const [name, colour, long] of [['--paper-grain', '90, 60, 20', 1], ['--wood-grain', '0, 0, 0', 46]]) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 180, height: 180 }), c = canvas.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < (long > 1 ? 130 : 900); i++) { c.fillStyle = `rgba(${colour}, ${Math.random() * (long > 1 ? 0.13 : 0.06)})`; c.fillRect(Math.random() * 180, Math.floor(Math.random() * 180), 1 + Math.random() * long * 2, 1); }
    document.documentElement.style.setProperty(name, `url(${canvas.toDataURL()})`);
  }
}
