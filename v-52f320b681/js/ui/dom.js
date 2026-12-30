/**
 * Drawing the page without losing anything: `h` describes an element, `patch` changes only what differs.
 * Focus, scroll and half-typed text live in the elements themselves, so keeping the elements keeps all three.
 * Text always goes in as text, never as HTML.
 */

const SVG = 'http://www.w3.org/2000/svg';
const LIVE = new Set(['value', 'checked', 'hidden', 'open', 'inert']);
const smooth = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => smooth.matches;

/** h('p', { class: 'x', onclick: f, key: 'a' }, 'text', child, [more], null). Empty children are skipped. */
export function h(tag, props, ...kids) {
  return { tag, props: props ?? {}, key: props?.key, kids: kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false && k !== '').map(k => (typeof k === 'object' ? k : { text: String(k) })) };
}

const same = (a, b) => a.key === b.key && a.tag === b.tag;

function make(v, inSvg) {
  if (v.tag === undefined) return document.createTextNode(v.text);
  return inSvg || v.tag === 'svg' ? document.createElementNS(SVG, v.tag) : document.createElement(v.tag);
}

/** One listener per kind for the life of the element; what it does may change with every patch. */
function listen(el, kind, act) {
  el.acts ??= {};
  if (!(kind in el.acts)) el.addEventListener(kind, e => el.acts[kind]?.(e));
  el.acts[kind] = act;
}

function setProps(el, was, now) {
  for (const k in was) if (!(k in now) && k !== 'key' && k !== 'paint') k.startsWith('on') ? (el.acts[k.slice(2)] = null) : LIVE.has(k) ? (el[k] = k === 'value' ? '' : false) : el.removeAttribute(k);
  for (const k in now) {
    const v = now[k];
    if (k === 'key' || k === 'paint') continue;
    if (k.startsWith('on')) { listen(el, k.slice(2), v); continue; }
    if (k === 'value') { if (el.value !== String(v) && el !== document.activeElement) el.value = v; continue; }
    if (was[k] === v) continue;
    if (LIVE.has(k)) el[k] = !!v;
    else if (v === null || v === undefined || v === false) el.removeAttribute(k);
    else el.setAttribute(k, v === true ? '' : v);
  }
  // A picture is drawn again only when its key changes.
  if (now.paint && now.paint[0] !== was.paint?.[0]) queue(el, now.paint[1], now.paint[0]);
}

export function patch(host, kids, inSvg = host.namespaceURI === SVG) {
  const old = host.drawn ?? [], byKey = new Map(), rest = [];
  for (const v of old) v.key === undefined ? rest.push(v) : byKey.set(v.key, v);
  let next = 0;
  const kept = new Set();
  for (const v of kids) {
    let was = v.key === undefined ? rest[next] : byKey.get(v.key);
    if (v.key === undefined && was) {
      if (!same(was, v)) { const at = rest.findIndex((r, i) => i > next && same(r, v)); was = rest[at]; next = at < 0 ? next : at; }
      if (was) next++;
    }
    if (was && same(was, v) && !kept.has(was)) {
      v.el = was.el;
      kept.add(was);
      if (v.tag === undefined) { if (was.text !== v.text) v.el.data = v.text; continue; }
    } else {
      was = null;
      v.el = make(v, inSvg);
    }
    if (v.tag === undefined) continue;
    setProps(v.el, was?.props ?? {}, v.props);
    patch(v.el, v.kids, inSvg || v.tag === 'svg');
    // A select or a slider takes its value only once its options exist.
    if (!was && 'value' in v.props) v.el.value = v.props.value;
  }
  for (const v of old) if (!kept.has(v)) v.el.remove();
  let at = host.firstChild;
  for (const { el } of kids) { if (el === at) at = at.nextSibling; else host.insertBefore(el, at); }
  host.drawn = kids;
}

/* ---------------------------------------------------------------- Pictures */

const waiting = new Map();
let soon = 0;
/** Portraits take a few milliseconds each, so a full list appears over a few frames instead of stopping one. */
function queue(el, draw, key) {
  waiting.set(el, [draw, key]);
  soon ||= setTimeout(paintSome, 0);
}
export function paintSome(ms = 4) {
  clearTimeout(soon);
  soon = 0;
  const end = performance.now() + (typeof ms === 'number' ? ms : 4);
  for (const [el, [draw]] of waiting) {
    waiting.delete(el);
    if (el.isConnected) draw(el);
    if (performance.now() > end) break;
  }
  if (waiting.size) soon = setTimeout(paintSome, 12);
}

/** A canvas as sharp as the screen. `size` is its width in CSS pixels, or [w, h]. */
export function picture(key, size, draw, props = {}) {
  const [w, t] = Array.isArray(size) ? size : [size, size], k = Math.min(3, Math.max(1, devicePixelRatio || 1));
  return h('canvas', { width: Math.round(w * k), height: Math.round(t * k), style: `width:${w}px;height:${t}px`, 'aria-hidden': 'true', ...props, paint: [`${key}|${w}|${t}|${k}`, draw] });
}

/* ---------------------------------------------------------------- Small things every screen uses */

/** A button. `off` is why it can't be pressed now: it stays reachable, and pressing it says why. */
export function button(label, act, { off = null, ...props } = {}) {
  return h('button', { type: 'button', ...props, class: `btn ${props.class ?? ''}`, 'aria-disabled': off ? 'true' : null, 'data-tip': props['data-tip'] ?? off, onclick: e => (off ? button.refuse?.(off) : act(e)) }, label);
}

/** A bar from 0 to 1. It is moved with a transform, so it costs no layout. */
export function bar(share, kind, label, text) {
  const v = Math.max(0, Math.min(1, share || 0));
  return h('div', { class: `bar ${kind}`, role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(v * 100), 'aria-valuetext': text ?? null },
    h('i', { style: `transform:scaleX(${v.toFixed(3)})` }), text ? h('span', null, text) : null);
}

/** Tabs along the top of a panel, with the arrow keys the way tabs should have them. */
export function tabs(list, now, pick, label = 'Sections') {
  const go = (e, by) => { const i = (list.findIndex(([id]) => id === now) + by + list.length) % list.length; pick(list[i][0]); e.preventDefault(); e.stopPropagation(); e.currentTarget.children[i].focus(); };
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': label, onkeydown: e => { if (e.key === 'ArrowRight') go(e, 1); else if (e.key === 'ArrowLeft') go(e, -1); } },
    list.map(([id, name, n]) => h('button', { key: id, type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(id === now), tabindex: id === now ? 0 : -1, onclick: () => pick(id) }, name, n ? h('b', { class: 'count' }, n) : null)));
}

export const row = (...kids) => h('div', { class: 'row' }, ...kids);
export const say = n => Math.round(n).toLocaleString('en-US');
