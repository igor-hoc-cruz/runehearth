/** Before the game: the title, and the man you are going to be. */
import { paintObject, paintPerson, paintTree } from '../art.js';
import { TRAITS } from '../data/people.js';
import { LIFETIME } from '../rules/life.js';
import { button, h, picture, row } from './dom.js';
import { glyph } from './glyphs.js';
import { controlsList, importBox, volumes } from './screens.js';
import { portrait } from './words.js';

/* ================================================================ Title */

const RIDGES = [[0.5, 0.055, 1.3, '#6d5a78'], [0.57, 0.05, 2.3, '#54486a'], [0.66, 0.035, 1.7, '#3f4055']];
const HIM = { skin: '#ecc19c', hair: '#5a3a24', hairStyle: 'messy', eyes: '#3f6a7a', outfit: 'novice', colour: '#2a7078', colour2: '#e8d8b0', extras: [], height: 1.06 };
const HER = { skin: '#f6d7bd', hair: '#a8432f', hairStyle: 'long', eyes: '#4f7a45', outfit: 'dress', colour: '#8a3a52', colour2: '#f0e2c0', extras: ['fox-ears', 'fox-tail'], height: 0.98 };

/** Dusk over the town, painted once for each size of the window. */
function dusk(canvas) {
  const c = canvas.getContext('2d'), k = canvas.width / parseFloat(canvas.style.width), W = canvas.width / k, H = canvas.height / k, unit = Math.min(1.25, Math.max(0.62, H / 760));
  c.setTransform(k, 0, 0, k, 0, 0);
  // Rings of light around the setting sun, flat, the way a poster would have them.
  c.fillStyle = '#2e2a4a'; c.fillRect(0, 0, W, H);
  ['#3c3356', '#523f63', '#7a4f6c', '#a9616a', '#d98a62', '#efb36e'].forEach((colour, i) => { c.fillStyle = colour; c.beginPath(); c.ellipse(W * 0.72, H * 0.55, Math.max(W, H) * (0.86 - i * 0.14), H * (0.66 - i * 0.1), 0, 0, 7); c.fill(); });
  c.fillStyle = '#ffe2a0'; c.beginPath(); c.arc(W * 0.72, H * 0.55, 46 * unit, 0, 7); c.fill();
  c.fillStyle = '#fff3cf';
  const any = n => { const v = Math.sin(n) * 43758.5; return v - Math.floor(v); }; // the same sky on every redraw
  for (let i = 0; i < 60; i++) { const x = any(i + 1) * W, y = any(i + 101) * H * 0.26; c.fillRect(x, y, i % 5 ? 1.4 : 2.4, i % 5 ? 1.4 : 2.4); }
  for (const [y, wave, pace, colour] of RIDGES) {
    c.fillStyle = colour; c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, H * (y + wave * (Math.sin(x / 210 * pace + y * 40) * 0.6 + Math.sin(x / 90 * pace) * 0.25)));
    c.lineTo(W, H); c.fill();
  }
  const hill = x => H * 0.8 - Math.sin(x / W * Math.PI) * H * 0.05;
  c.fillStyle = '#3d5238'; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, hill(x)); c.lineTo(W, H); c.fill();
  const put = (x, s, draw, down = 0) => { c.save(); c.filter = 'brightness(0.72) saturate(0.8)'; c.translate(x, hill(x) + down); c.scale(s * unit, s * unit); draw(); c.restore(); };
  for (const [x, w, v] of [[0.62, 5, 0], [0.8, 4, 1]]) put(W * x, 0.62, () => paintObject(c, { type: 'house', id: `t${v}`, x: 0, y: 0, w, h: 3, dir: 0, variant: v }), 30);
  [0.02, 0.1, 0.55, 0.77, 0.95, 1].forEach((x, i) => put(W * x, 0.8 + (i % 3) * 0.12, () => paintTree(c, 'town', i % 3), 24 + (i % 2) * 14));
  c.fillStyle = '#2a3b2e'; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, H * 0.93 - Math.sin(x / W * 3.3 + 0.4) * H * 0.05); c.lineTo(W, H); c.fill();
  const two = W < 700 ? 0.5 : 0.66, ground = H * 0.93 - Math.sin(two * 3.3 + 0.4) * H * 0.05 + 12;
  for (const [look, dx, female] of [[HIM, -34, false], [HER, 34, true]]) { c.save(); c.translate(W * two + dx * unit, ground); c.scale(1.15 * unit, 1.15 * unit); paintPerson(c, look, { female }); c.restore(); }
}

const ends = kids => h('div', { class: 'title-card window', role: 'dialog', 'aria-label': 'Runehearth' }, kids);

export function drawTitle(ctx, t) {
  const { game } = ctx, saved = game.hasSave(), go = view => { t.view = view; t.error = null; ctx.refresh(); ctx.focusFirst(); }, back = button([glyph('back', 18), 'Back'], () => go('home'), { class: 'small' });
  const carryOn = () => { const why = game.resume(); if (why) { t.why = why; go('broken'); } };
  const views = {
    home: () => [h('div', { class: 'mainmenu' },
      saved ? button('Continue', carryOn, { class: 'main big' }) : null, button('New life', () => (saved ? go('sure') : ctx.create()), { class: saved ? 'big' : 'main big' }),
      button('Bring in a save', () => go('import'), { class: 'big' }), button('Controls', () => go('controls'), { class: 'big' }), button('Sound', () => go('sound'), { class: 'big' }))],
    sure: () => [ends([h('h2', null, 'Start over?'), h('p', null, 'There is already a life saved in this browser. A new one takes its place, and the old one is gone. If you want to keep it, continue it first and download it from the menu.'), row(button('Keep it', () => go('home'), { class: 'main' }), button('Start a new life', () => ctx.create()))])],
    broken: () => [ends([h('h2', null, 'That save would not open'), h('p', null, 'Sorry. Something in it is damaged, or it comes from another version of the game. A copy of it was put aside in this browser, so nothing more is lost.'), h('p', { class: 'dim' }, t.why), row(button('Start a new life', () => ctx.create(), { class: 'main' }), button('Bring in a save', () => go('import')), button('Back', () => go('home')))])],
    import: () => [ends([back, h('h2', null, 'Bring in a save'), saved ? h('p', { class: 'dim' }, 'It takes the place of the life saved in this browser.') : null, importBox(ctx, t)])],
    controls: () => [ends([back, h('h2', null, 'Controls'), controlsList()])],
    sound: () => [ends([back, h('h2', null, 'Sound'), volumes(ctx)])],
  };
  return [picture('dusk', [innerWidth, innerHeight], dusk, { class: 'scene' }), h('div', { class: `front ${t.view}` }, h('header', null, h('h1', null, 'Runehearth'), h('p', null, 'A small town, a long road, and somebody to come home to.')), views[t.view]())];
}

/* ================================================================ Making a man */

const SKINS = [['#f6d7bd', 'Pale'], ['#ecc19c', 'Fair'], ['#d9a577', 'Tan'], ['#c98f62', 'Bronze'], ['#a66f47', 'Brown'], ['#7d4f32', 'Dark brown'], ['#5a3825', 'Deep brown']];
const HAIRS = [['#2b2024', 'Black'], ['#5a3a24', 'Brown'], ['#8a5a34', 'Chestnut'], ['#c08a45', 'Honey'], ['#e2c27a', 'Blond'], ['#a8432f', 'Red'], ['#8b8f98', 'Grey'], ['#e6e4de', 'White'], ['#3b5a86', 'Blue'], ['#4c7a5a', 'Green']];
const STYLES = [['short', 'Short'], ['messy', 'Messy'], ['wavy', 'Wavy'], ['curly', 'Curly'], ['long', 'Long'], ['ponytail', 'Ponytail'], ['shaved', 'Shaved'], ['beard', 'Short, with a beard']];
const EYES = [['#5a3a22', 'Brown'], ['#7a5a2a', 'Hazel'], ['#4f7a45', 'Green'], ['#3f6a9a', 'Blue'], ['#6a7580', 'Grey'], ['#8a5a9a', 'Violet']];
const CLOTHES = [['#2a7078', 'Teal'], ['#8a3a34', 'Red'], ['#4f6a3a', 'Moss'], ['#3f4f86', 'Navy'], ['#b0752c', 'Ochre'], ['#6a4a7a', 'Plum'], ['#4a4a52', 'Slate'], ['#c8b48a', 'Linen']];
const NAMES = ['Aren', 'Corin', 'Edric', 'Gareth', 'Halden', 'Ivo', 'Joren', 'Kellan', 'Leif', 'Marek', 'Orin', 'Rhys', 'Stellan', 'Theo', 'Weyland'];
const pick = list => list[Math.floor(Math.random() * list.length)];

export function someone() {
  const traits = [];
  for (const n = 3 + Math.floor(Math.random() * 3); traits.length < n;) { const id = pick(Object.keys(TRAITS)); if (!traits.includes(id) && !traits.includes(TRAITS[id].opposite)) traits.push(id); }
  return { name: pick(NAMES), look: { ...HIM, skin: pick(SKINS)[0], hair: pick(HAIRS.slice(0, 8))[0], hairStyle: pick(STYLES)[0], eyes: pick(EYES)[0], colour: pick(CLOTHES)[0] }, traits, wish: pick(Object.keys(LIFETIME)) };
}

export function drawCreate(ctx, m) {
  const set = (key, value) => { m.look = { ...m.look, [key]: value }; ctx.refresh(); };
  const swatches = (label, key, list) => h('div', { class: 'choice', role: 'group', 'aria-label': label }, h('span', { class: 'label' }, label), h('div', { class: 'wrap' }, list.map(([colour, name]) => h('button', { key: colour, type: 'button', class: 'swatch', style: `--c:${colour}`, 'aria-pressed': String(m.look[key] === colour), 'aria-label': name, 'data-tip': name, onclick: () => set(key, colour) }))));
  const missing = !m.name.trim() ? 'He needs a name' : m.traits.length < 3 ? `Choose ${3 - m.traits.length} more trait${m.traits.length === 2 ? '' : 's'}` : !m.wish ? 'Choose what he wants from life' : null;
  return [h('div', { class: 'maker' }, h('div', { class: 'window full', role: 'dialog', 'aria-label': 'Who are you?' },
    h('header', { class: 'bar-top' }, h('h2', null, 'Who are you?'), button([glyph('dice', 18), 'Surprise me'], () => { Object.assign(m, someone()); ctx.refresh(); }, { class: 'small' }), button(glyph('close', 20), () => ctx.toTitle(), { class: 'close', 'aria-label': 'Back to the title' })),
    h('div', { class: 'maker-body' },
      h('div', { class: 'mirror' }, portrait(m.look, ctx.small() ? 128 : 232, { mood: 'happy', label: 'How he looks' }), h('label', { class: 'field' }, h('span', { class: 'label' }, 'Name'), h('input', { type: 'text', maxlength: 16, autocomplete: 'off', spellcheck: 'false', value: m.name, oninput: e => { m.name = e.target.value; ctx.refresh(); } }))),
      h('div', { class: 'looks' }, swatches('Skin', 'skin', SKINS),
        h('div', { class: 'choice', role: 'group', 'aria-label': 'Hair' }, h('span', { class: 'label' }, 'Hair'), h('div', { class: 'wrap' }, STYLES.map(([id, name]) => h('button', { key: id, type: 'button', class: 'style', 'aria-pressed': String(m.look.hairStyle === id), 'aria-label': name, 'data-tip': name, onclick: () => set('hairStyle', id) }, portrait({ ...m.look, hairStyle: id }, 46))))),
        swatches('Hair colour', 'hair', HAIRS), swatches('Eyes', 'eyes', EYES), swatches('Clothes', 'colour', CLOTHES)),
      h('div', { class: 'nature' }, h('h3', null, 'What is he like?', h('small', null, `${m.traits.length} chosen, 3 to 5`)),
        h('div', { class: 'wrap' }, Object.entries(TRAITS).map(([id, t]) => { const on = m.traits.includes(id), off = !on && (m.traits.includes(t.opposite) ? `He can't be both ${t.name.toLowerCase()} and ${TRAITS[t.opposite].name.toLowerCase()}` : m.traits.length >= 5 ? 'Five is enough for anyone' : null);
          return button(t.name, () => { m.traits = on ? m.traits.filter(x => x !== id) : [...m.traits, id]; ctx.refresh(); }, { key: id, class: 'chip', 'aria-pressed': String(on), 'data-tip': t.text, off }); })),
        m.traits.length ? h('ul', { class: 'traits' }, m.traits.map(id => h('li', { key: id }, h('strong', null, TRAITS[id].name), h('span', null, TRAITS[id].text)))) : null,
        h('h3', null, 'What does he want from life?'),
        h('div', { class: 'wishpick', role: 'group', 'aria-label': 'Lifetime wish' }, Object.entries(LIFETIME).map(([id, w]) => h('button', { key: id, type: 'button', class: 'option', 'aria-pressed': String(m.wish === id), onclick: () => { m.wish = id; ctx.refresh(); } }, h('span', null, w.name), h('small', null, w.text)))))),
    h('footer', null, h('span', { class: 'dim' }, missing ?? 'Your cottage is ready, and the kettle is on.'), button('Begin', () => ctx.game.start({ name: m.name.trim(), look: m.look, traits: m.traits, wish: m.wish }), { class: 'main big', off: missing }))))];
}
