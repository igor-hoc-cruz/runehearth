/**
 * Every map, every place where people can be, and what can be walked or shot through.
 * Outside maps are drawn by a small toolkit: rivers first, then paths and clearings (which are locked), then
 * woods and rocks grow in whatever is left. Each map has its own seed, so it is the same map every time.
 *
 * A cell is a whole number; an object covers x to x+w-1 and y to y+h-1. Houses carry `door: {x, y}`, the open
 * cell in front of the door. `light` is how much daylight a map gets: 1 outside, about 0.3 in a dungeon.
 * `safe` lists circles [x, y, radius] where people live and no monster should appear. A boss spawn has its own x and y.
 */

export const MAPS = {};
export const PLACES = {};

const BLOCKED = 'X~T^', OPAQUE = 'XT^';
const WALK_OVER = ['rug', 'crop'];                                                    // not solid unless they say so
const LOW = ['fence', 'fishing-spot', 'fountain', 'bed', 'table', 'chair', 'bench'];  // solid, but a shot flies over
const solidity = new WeakMap();                                                       // map -> what its objects block, worked out once

/** 0 nothing, 1 blocks walking, 2 blocks walking and shots. */
function objectBlock(map, x, y) {
  let grid = solidity.get(map);
  if (!grid) {
    grid = new Uint8Array(map.w * map.h);
    for (const o of map.objects) {
      if (!(o.solid ?? !WALK_OVER.includes(o.type))) continue;
      const block = LOW.includes(o.type) ? 1 : 2;
      for (let j = o.y; j < o.y + o.h; j++) for (let i = o.x; i < o.x + o.w; i++) grid[j * map.w + i] = Math.max(block, grid[j * map.w + i]);
    }
    solidity.set(map, grid);
  }
  return grid[y * map.w + x];
}
const cellOf = (map, x, y) => [typeof map === 'string' ? MAPS[map] : map, Math.floor(x), Math.floor(y)];

/** Can someone stand here? Takes a map or its id. */
export function isOpen(which, x, y) {
  const [map, cx, cy] = cellOf(which, x, y);
  if (cx < 0 || cy < 0 || cx >= map.w || cy >= map.h) return false;
  return !BLOCKED.includes(map.ground[cy][cx]) && objectBlock(map, cx, cy) === 0;
}
/** Does a shot pass here? Water, fences and low furniture let it through. */
export function isClear(which, x, y) {
  const [map, cx, cy] = cellOf(which, x, y);
  if (cx < 0 || cy < 0 || cx >= map.w || cy >= map.h) return false;
  return !OPAQUE.includes(map.ground[cy][cx]) && objectBlock(map, cx, cy) < 2;
}

/* ---------- The toolkit ---------- */

class Sheet {
  constructor(id, name, w, h, base, { wall = 'T', ...about }) {
    Object.assign(this, { id, name, w, h, base, wall, about, objects: [], portals: [], fishing: [] });
    this.g = Array.from({ length: h }, () => Array(w).fill(base));
    this.lock = Array.from({ length: h }, () => new Uint8Array(w));
    this.seed = [...id].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0) | 0, 7);
    // Mixed hard on purpose: neighbours read this list at fixed distances, and a plain sequence shows up as stripes on the map.
    this.lattice = Float32Array.from({ length: 4096 }, (_, i) => {
      let n = Math.imul(i ^ this.seed, 0x85ebca6b);
      n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    });
  }
  chance() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Smooth noise, 0 to 1; `scale` is the size of its hills in cells. */
  noise(x, y, scale) {
    const fx = x / scale + 40, fy = y / scale + 40, ix = Math.floor(fx), iy = Math.floor(fy);
    const at = (i, j) => this.lattice[(i * 73 + j * 1511) & 4095];
    const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
    const top = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx, low = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
    return top * (1 - sy) + low * sy;
  }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  /** Paint one cell. Locked cells only change when the new paint is meant to be there. */
  put(x, y, tile, lock = false) {
    if (!this.inside(x, y) || (this.lock[y][x] && !lock)) return;
    this.g[y][x] = tile;
    if (lock) this.lock[y][x] = 1;
  }
  each(fn) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) fn(x, y, this.g[y][x]); return this; }
  rect(x, y, w, h, tile, lock = true) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.put(i, j, tile, lock);
    return this;
  }
  /** An uneven round patch: a clearing, a pond, a mesa. */
  blob(cx, cy, rx, ry, tile, { rough = 0.35, lock = true } = {}) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (Math.hypot((x - cx) / rx, (y - cy) / ry) < 1 - rough * this.noise(x, y, 3)) this.put(x, y, tile, lock);
    }
    return this;
  }
  /** Walk a bent line and stamp discs along it. */
  trace(points, radius, stamp, bend) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i], length = Math.hypot(bx - ax, by - ay);
      const sway = Math.min(3, length * bend) * (this.chance() < 0.5 ? -1 : 1), waves = length > 26 ? 2 : 1;
      for (let s = 0; s <= length; s += 0.4) {
        const t = s / length, off = Math.sin(t * Math.PI * waves) * sway;
        const x = ax + (bx - ax) * t - (by - ay) / length * off, y = ay + (by - ay) * t + (bx - ax) / length * off;
        const r = typeof radius === 'function' ? radius(x, y) : radius;
        for (let j = Math.round(y - r); j <= y + r; j++) for (let k = Math.round(x - r); k <= x + r; k++) if (Math.hypot(k - x, j - y) <= r + 0.2) stamp(k, j);
      }
    }
    return this;
  }
  river(points, radius = 1.8, tile = '~', bank = null) {
    if (bank) this.trace(points, radius + 1.2, (x, y) => { if (this.inside(x, y) && this.g[y][x] !== tile) this.put(x, y, bank); }, 0);
    return this.trace(points, (x, y) => radius * (0.75 + 0.5 * this.noise(x, y, 7)), (x, y) => this.put(x, y, tile), 0);
  }
  /** Where a path meets water it becomes a bridge. */
  path(points, tile = ':', radius = 1, bridge = 'b') {
    return this.trace(points, radius, (x, y) => {
      if (this.inside(x, y)) this.put(x, y, '~b'.includes(this.g[y][x]) ? bridge : tile, true);
    }, 0.1);
  }
  /** A thick, uneven rim. */
  border(tile, depth) {
    return this.each((x, y) => {
      const edge = Math.min(x, y, this.w - 1 - x, this.h - 1 - y);
      if (edge === 0 || edge < depth * (0.45 + 0.9 * this.noise(x, y, 6))) this.put(x, y, tile);
    });
  }
  /** Grow something in clumps (`amount` 0-1 of the land) plus a few `lone` ones, only on the tiles in `on`. */
  grow(tile, amount, { scale = 7, on = this.base, lone = 0 } = {}) {
    return this.each((x, y, here) => {
      if (on.includes(here) && !this.lock[y][x] && (this.noise(x + 200, y + tile.charCodeAt(0) * 9, scale) < amount || (lone && this.chance() < lone))) this.g[y][x] = tile;
    });
  }
  add(type, x, y, w = 1, h = 1, more = {}) {
    const water = type === 'fishing-spot';
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!water && BLOCKED.includes(this.g[j][i])) this.g[j][i] = this.base;
    }
    for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (this.inside(i, j)) this.lock[j][i] = 1; // nothing grows over it or against it
    this.objects.push({ type, x, y, w, h, dir: 0, ...more });
    return this;
  }
  /** Broken walls around a floor. `doors` are cells that stay open. */
  ruin(x, y, w, h, floor, { decay = 0.3, doors = [], wall = 'X' } = {}) {
    this.rect(x, y, w, h, floor);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const rim = i === x || j === y || i === x + w - 1 || j === y + h - 1;
      if (rim && this.chance() > decay && !doors.some(([dx, dy]) => dx === i && dy === j)) this.put(i, j, wall, true);
    }
    return this;
  }
  /** Stones, lamps or anything else in a ring, skipping spots that are already taken. */
  ring(type, cx, cy, rx, ry, n, more) {
    for (let i = 0; i < n; i++) {
      const x = Math.round(cx + Math.cos(i / n * Math.PI * 2) * rx), y = Math.round(cy + Math.sin(i / n * Math.PI * 2) * ry);
      if (!this.objects.some(o => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)) this.add(type, x, y, 1, 1, more);
    }
    return this;
  }
  place(id, x, y, dir, name, act, hidden = false) {
    PLACES[id] = { map: this.id, x, y, dir, name, act, hidden };
    return this;
  }
  /** A building with its door in the middle of the south wall. `to` leads inside; without it, a hidden place waits at the door. */
  house(id, name, x, y, w, h, style, to) {
    const door = { x: x + Math.floor(w / 2), y: y + h };
    this.add('house', x, y, w, h, { id, name, style, door });
    if (to) this.portals.push({ x: door.x, y: door.y, w: 1, h: 1, to });
    else this.place(id, door.x, door.y, 0, name, 'sleep', true);
    return this;
  }
  /** A way out on the rim, three cells wide, with a clear approach. */
  gate(side, at, to, tile = ':') {
    const { w, h } = this, deep = 4;
    const [x, y, gw, gh] = { N: [at - 1, 0, 3, deep], S: [at - 1, h - deep, 3, deep], W: [0, at - 1, deep, 3], E: [w - deep, at - 1, deep, 3] }[side];
    this.rect(x, y, gw, gh, tile);
    this.portals.push({ x: side === 'E' ? w - 1 : x, y: side === 'S' ? h - 1 : y, w: gw === 3 ? 3 : 1, h: gh === 3 ? 3 : 1, to });
    return this;
  }
  fish(...spots) { this.fishing.push(...spots); return this; }

  /** Put the finished map in MAPS: close off pockets nobody can reach, then set the fishing spots at the water's edge. */
  done(spawns = []) {
    const map = { id: this.id, name: this.name, w: this.w, h: this.h, indoor: false, lv: null, theme: this.id, light: 1, ...this.about,
      ground: this.g.map(row => row.join('')), objects: this.objects, portals: this.portals, spawns: spawns.map(([monster, n, x, y]) => ({ monster, n, ...(x && { x, y }) })) };
    const reached = reachable(map, this.portals[0].x, this.portals[0].y);
    this.each((x, y) => { if (!reached[y * this.w + x] && isOpen(map, x, y)) this.g[y][x] = this.wall; });
    map.ground = this.g.map(row => row.join(''));
    for (const [fx, fy] of this.fishing) {
      let best = null, near = 1e9;
      this.each((x, y, tile) => {
        const d = Math.hypot(x - fx, y - fy);
        if (tile === '~' && d < near && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => isOpen(map, x + i, y + j))) [best, near] = [[x, y], d];
      });
      if (best && !map.objects.some(o => o.x === best[0] && o.y === best[1])) map.objects.push({ type: 'fishing-spot', x: best[0], y: best[1], w: 1, h: 1, dir: 0 });
    }
    solidity.delete(map);
    MAPS[this.id] = map;
  }
}

/** Every cell that can be walked to from (x, y), as a grid of 0 and 1. */
export function reachable(map, x, y) {
  const seen = new Uint8Array(map.w * map.h), todo = [[x, y]];
  seen[y * map.w + x] = 1;
  while (todo.length) {
    const [cx, cy] = todo.pop();
    for (const [i, j] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (isOpen(map, i, j) && !seen[j * map.w + i]) { seen[j * map.w + i] = 1; todo.push([i, j]); }
    }
  }
  return seen;
}

/* ---------- Ways between the maps: [map, side, position] on both ends, on maps of these sizes ---------- */

const SIZE = { hollowmere: [64, 56], meadow: [80, 72], mine: [72, 60], woods: [84, 80], shore: [84, 72], desert: [88, 80], crypt: [64, 64], marsh: [84, 76], snowfield: [88, 84], ruins: [80, 80], keep: [72, 78] };
const WAYS = [
  ['hollowmere', 'S', 32, 'meadow', 'N', 40], ['meadow', 'E', 24, 'mine', 'W', 30], ['meadow', 'W', 44, 'woods', 'E', 44],
  ['woods', 'S', 30, 'shore', 'N', 30], ['woods', 'W', 30, 'marsh', 'E', 36], ['shore', 'W', 30, 'desert', 'E', 30], ['desert', 'N', 50, 'marsh', 'S', 50],
  ['marsh', 'N', 26, 'snowfield', 'S', 40], ['snowfield', 'N', 60, 'ruins', 'S', 40], ['ruins', 'N', 40, 'keep', 'S', 36],
];
/** Where someone arrives: two steps in from that side. */
function arrival(map, side, at) {
  const [w, h] = SIZE[map];
  return { map, ...{ N: { x: at, y: 2 }, S: { x: at, y: h - 3 }, W: { x: 2, y: at }, E: { x: w - 3, y: at } }[side] };
}
function gates(sheet, tile) {
  for (const [a, sideA, atA, b, sideB, atB] of WAYS) {
    if (a === sheet.id) sheet.gate(sideA, atA, arrival(b, sideB, atB), tile);
    if (b === sheet.id) sheet.gate(sideB, atB, arrival(a, sideA, atA), tile);
  }
  return sheet;
}
const sheet = (id, name, base, about) => new Sheet(id, name, ...SIZE[id], base, about);

/* ---------- Hollowmere, the town ---------- */
{
  const inside = (map, x, y) => ({ map, x, y });
  const s = sheet('hollowmere', 'Hollowmere', '.', { theme: 'town' });
  s.border('T', 2.2);
  // The pond in the park, and the stream that leaves it under the trees.
  s.river([[57, 0], [57, 8]], 1).blob(56, 9, 5, 4, '~', { rough: 0.25 });
  // South wall and the gate.
  s.rect(0, 53, 64, 1, 'X').rect(30, 52, 1, 2, 'X').rect(34, 52, 1, 2, 'X');
  gates(s, '#');
  // Streets.
  s.rect(4, 16, 57, 2, ':').rect(3, 25, 58, 3, ':').rect(3, 36, 58, 2, ':').rect(3, 44, 58, 2, ':').rect(33, 51, 26, 1, ':');
  s.rect(12, 16, 2, 30, ':').rect(50, 16, 2, 30, ':').rect(31, 15, 3, 41, '#');
  s.rect(24, 21, 17, 13, '#').rect(22, 25, 2, 3, '#').rect(41, 25, 2, 3, '#');
  // Paths from every door to its street.
  const lane = (x, y, h) => s.rect(x, y, 1, h, ':');
  s.house('chapel', 'Chapel of the Ember', 28, 7, 9, 7, 0, inside('chapel', 9, 18)).rect(31, 14, 3, 2, '#');
  s.house('library', 'The Library', 18, 9, 7, 6, 1, inside('library', 10, 14)); lane(21, 15, 1);
  s.house('tavern', 'The Kettle and Crown', 14, 18, 8, 6, 2, inside('tavern', 11, 14)); lane(18, 24, 1);
  s.house('guildhall', 'Adventurers\' Guild', 42, 18, 8, 6, 3, inside('guildhall', 10, 14)); lane(46, 24, 1);
  s.house('smithy', 'Tamsin\'s Forge', 42, 29, 6, 5, 4, inside('smithy', 8, 10)); lane(45, 34, 2);
  s.house('store', 'Sabine\'s Sundries', 16, 29, 6, 5, 5, inside('store', 8, 10)); lane(19, 34, 2);
  s.house('bathhouse', 'The Bathhouse', 53, 28, 7, 6, 6, inside('bathhouse', 10, 14)); lane(56, 34, 2);
  s.house('home', 'Your Cottage', 14, 39, 6, 4, 7, inside('home', 7, 10)); lane(17, 43, 1);
  const HOUSES = [[4, 19, 1], [4, 29, 2], [6, 10, 3], [22, 39, 4], [36, 39, 5], [43, 39, 6], [54, 39, 8], [4, 39, 9], [37, 46, 0], [44, 46, 1]];
  HOUSES.forEach(([x, y, style], i) => { s.house(`house${i + 1}`, `House ${i + 1}`, x, y, 5, 4, style); });
  for (const [x, y, h] of [[6, 23, 2], [6, 33, 3], [8, 14, 2], [24, 43, 1], [38, 43, 1], [45, 43, 1], [56, 43, 1], [6, 43, 1], [39, 50, 1], [46, 50, 1]]) lane(x, y, h);
  // The square.
  s.add('fountain', 31, 26, 3, 3, { id: 'fountain', name: 'The Hearth Fountain' }).place('square-fountain', 32, 30, 2, 'By the fountain', 'idle');
  [[26, 22], [37, 22], [26, 28], [37, 28]].forEach(([x, y], i) => s.add('bench', x, y, 2, 1, { solid: false }).place(`square-bench${i + 1}`, x, y, 0, 'A bench on the square', 'sit'));
  [[25, 'Fruit and flowers'], [28, 'Odds and ends'], [36, 'Fish, mostly fresh']].forEach(([x, name], i) =>
    s.add('stall', x, 32, 3, 1, { id: `stall${i + 1}`, name }).place(`market-stall${i + 1}`, x + 1, 31, 0, `Market stall: ${name.toLowerCase()}`, 'work'));
  for (const [x, y] of [[24, 21], [40, 21], [24, 33], [40, 33], [29, 24], [35, 24], [30, 40], [34, 40], [30, 48], [34, 48], [11, 24], [52, 24], [11, 35], [52, 35], [40, 15], [16, 15]]) s.add('lamp', x, y);
  s.add('board', 41, 23, 1, 1, { id: 'town-board', name: 'Notice board' }).add('sign', 34, 50, 1, 1, { text: 'South: the meadow. Be home for supper.' });
  s.add('well', 22, 22, 2, 2).add('statue', 30, 19, 1, 1, { name: 'The First Lamplighter' }).add('portal-stone', 28, 48, 1, 1, { id: 'stone-hollowmere', name: 'Waystone of Hollowmere' });
  // Park and pond.
  s.path([[53, 16], [52, 12], [52, 5]], ':', 0.6).add('bench', 51, 7, 1, 1, { solid: false, dir: 3 }).add('bench', 51, 11, 1, 1, { solid: false, dir: 3 }).add('tree-big', 47, 3, 2, 2);
  s.place('park-bench1', 51, 7, 3, 'A bench by the pond', 'sit').place('park-bench2', 51, 11, 3, 'The other bench by the pond', 'sit').place('pond', 53, 13, 3, 'The town pond', 'fish').rect(53, 13, 2, 1, '.');
  s.fish([54, 12], [51, 9], [58, 13]);
  // Graveyard beside the chapel.
  s.rect(39, 6, 7, 8, ',').path([[42, 16], [42, 8]], ':', 0.3).place('graveyard', 42, 9, 2, 'The old graves', 'idle');
  for (const [x, y] of [[40, 7], [44, 7], [40, 9], [44, 9], [40, 11], [44, 11]]) s.add('grave', x, y);
  for (let x = 38; x <= 46; x++) if (x !== 42) s.add('fence', x, 14);
  // The guard's yard.
  s.rect(54, 18, 7, 6, 's').add('dummy', 55, 19).add('dummy', 57, 19).add('dummy', 59, 19).add('barrel', 54, 23).add('crate', 60, 23);
  s.place('training-yard', 57, 21, 2, 'The training yard', 'train').place('town-gate', 35, 51, 0, 'The town gate', 'guard');
  // Farm, and the player's own beds of earth beside it. Only the player's beds have ids: plot1 to plot8.
  s.rect(4, 47, 7, 5, 'o').rect(14, 47, 8, 4, '.');
  for (let y = 47; y <= 51; y += 2) for (let x = 4; x <= 10; x++) if (x !== 7) s.add('crop', x, y, 1, 1, { owner: 'juniper' });
  s.rect(7, 46, 1, 6, ':').place('farm', 7, 49, 0, 'Juniper\'s field', 'farm').add('barrel', 11, 47).add('crate', 11, 48);
  for (let i = 0; i < 8; i++) { const x = 14 + (i % 4) * 2, y = i < 4 ? 47 : 49; s.rect(x, y, 1, 1, 'o').add('crop', x, y, 1, 1, { id: `plot${i + 1}`, owner: 'player' }); }
  s.add('fence', 13, 47).add('fence', 13, 49).add('sign', 22, 46, 1, 1, { text: 'Yours, if you water it.' });
  // Tobias keeps his timber behind the last house.
  s.add('crate', 51, 47).add('crate', 52, 47).add('barrel', 51, 48).add('fence', 54, 48).add('fence', 55, 48);
  // An orchard in the north-west, flowers wherever people do not walk.
  for (let y = 4; y <= 8; y += 2) for (let x = 5; x <= 15; x += 2) s.put(x, y, 'T', true);
  s.grow('f', 0.3, { scale: 4 }).grow(',', 0.38, { scale: 6 }).grow('T', 0.17, { scale: 5, on: '.,', lone: 0.006 });
  s.done();
}

/* ---------- Indoors: a room is walls, a floor, a door in the south wall and a list of [type, x, y, w, h, extras] ---------- */

function room(id, name, w, h, floor, { back, walls = [], floors = [], things, places, home, light = 0.95 }) {
  const s = new Sheet(id, name, w, h, floor, { indoor: true, theme: 'indoor', light, wall: 'X', ...(home && { home }) });
  s.rect(0, 0, w, 1, 'X').rect(0, h - 1, w, 1, 'X').rect(0, 0, 1, h, 'X').rect(w - 1, 0, 1, h, 'X');
  for (const [x, y, ww, hh, tile] of floors) s.rect(x, y, ww, hh, tile);
  for (const [x, y, ww, hh] of walls) s.rect(x, y, ww, hh, 'X');
  const house = MAPS.hollowmere.objects.find(o => o.id === id), at = back - 1;
  s.rect(at, h - 1, 2, 1, floor);
  s.portals.push({ x: at, y: h - 1, w: 2, h: 1, to: { map: 'hollowmere', x: house.door.x, y: house.door.y + 1 } });
  for (const [type, x, y, tw = 1, th = 1, more = {}] of things) s.add(type, x, y, tw, th, ['bed', 'chair', 'bench', 'pew'].includes(type) ? { solid: false, ...more } : more);
  for (const [pid, ...rest] of places) s.place(pid, ...rest);
  s.done();
}

room('home', 'Your Cottage', 16, 12, '=', { back: 8, home: true,
  walls: [[11, 1, 1, 2], [11, 4, 1, 2], [11, 5, 4, 1]], floors: [[12, 1, 3, 4, 't'], [11, 3, 1, 1, '='], [5, 6, 4, 3, 'r']],
  things: [['bed', 1, 1, 2, 2, { id: 'bed' }], ['wardrobe', 3, 1], ['fireplace', 5, 1, 2, 1], ['stove', 8, 1], ['counter', 9, 1, 2, 1], ['bath', 13, 1, 2, 1], ['toilet', 14, 3], ['mirror', 12, 1],
    ['table', 6, 6, 2, 2], ['chair', 5, 6, 1, 1, { dir: 3 }], ['chair', 8, 6, 1, 1, { dir: 1 }], ['bookcase', 1, 5], ['chest', 1, 8, 1, 1, { id: 'chest' }], ['lamp', 1, 10], ['plant', 14, 10], ['shelf', 14, 6]],
  places: [['home-bed', 2, 2, 0, 'Your bed', 'sleep'], ['home-guest1', 8, 6, 1, 'At your table', 'sit'], ['home-guest2', 5, 6, 3, 'At your table', 'sit']] });

room('tavern', 'The Kettle and Crown', 22, 16, '=', { back: 11,
  walls: [[15, 1, 1, 2], [15, 4, 1, 2], [16, 5, 5, 1]], floors: [[16, 1, 5, 4, 't'], [15, 3, 1, 1, '='], [1, 10, 5, 4, 'r']],
  things: [['shelf', 6, 1, 4, 1], ['counter', 5, 3, 7, 1, { id: 'bar' }], ['barrel', 11, 1], ['barrel', 12, 1], ['fireplace', 2, 1, 2, 1],
    ['stove', 17, 1, 2, 1], ['counter', 19, 1, 2, 1], ['table', 18, 3, 2, 1], ['crate', 20, 4], ['stage', 1, 10, 5, 3, { solid: false }], ['instrument', 1, 10],
    ['table', 8, 6, 2, 1], ['chair', 7, 6, 1, 1, { dir: 3 }], ['chair', 10, 6, 1, 1, { dir: 1 }], ['table', 14, 7, 2, 1], ['chair', 13, 7, 1, 1, { dir: 3 }], ['chair', 16, 7, 1, 1, { dir: 1 }],
    ['table', 8, 10, 2, 1], ['chair', 7, 10, 1, 1, { dir: 3 }], ['chair', 10, 10, 1, 1, { dir: 1 }], ['table', 15, 11, 2, 1], ['chair', 14, 11, 1, 1, { dir: 3 }], ['chair', 17, 11, 1, 1, { dir: 1 }],
    ['lamp', 1, 5], ['lamp', 20, 6], ['plant', 20, 14], ['plant', 1, 14], ['toilet', 20, 9]],
  places: [['tavern-bar', 8, 2, 0, 'Behind the bar', 'work'], ['tavern-kitchen', 17, 2, 2, 'The tavern kitchen', 'cook'], ['tavern-table1', 7, 6, 3, 'A table by the bar', 'sit'], ['tavern-table2', 13, 7, 3, 'The long table', 'sit'],
    ['tavern-table3', 10, 10, 1, 'A table near the stage', 'sit'], ['tavern-table4', 14, 11, 3, 'The corner table', 'sit'], ['tavern-stage', 3, 11, 0, 'The little stage', 'play']] });

room('chapel', 'Chapel of the Ember', 18, 20, 't', { back: 9, light: 0.85,
  walls: [[13, 1, 1, 3], [13, 5, 1, 3], [13, 7, 4, 1]], floors: [[8, 4, 2, 15, 'r'], [13, 4, 1, 1, 't']],
  things: [['altar', 7, 2, 4, 1, { id: 'altar' }], ['brazier', 5, 2], ['brazier', 12, 2], ['statue', 2, 2], ...[7, 10, 13].flatMap(y => [['pew', 3, y, 4, 1, { dir: 2 }], ['pew', 11, y + 1, 4, 1, { dir: 2 }]]),
    ['bed', 14, 1, 1, 2], ['bed', 16, 1, 1, 2], ['shelf', 16, 6], ['lamp', 1, 17], ['lamp', 16, 17], ['bookcase', 1, 5], ['plant', 1, 15]],
  places: [['chapel-altar', 9, 3, 0, 'Before the altar', 'pray'], ['chapel-pew1', 5, 7, 2, 'A front pew', 'pray'], ['chapel-pew2', 12, 11, 2, 'A quiet pew', 'pray'], ['chapel-infirmary', 15, 4, 0, 'The infirmary', 'work']] });

room('guildhall', 'Adventurers\' Guild', 20, 16, '=', { back: 10,
  walls: [[13, 7, 1, 4], [13, 13, 1, 2]], floors: [[14, 7, 5, 8, 's'], [13, 11, 1, 2, '='], [7, 6, 5, 4, 'r']],
  things: [['counter', 6, 4, 6, 1, { id: 'guild-counter' }], ['bookcase', 7, 1, 2, 1], ['shelf', 10, 1, 2, 1], ['board', 2, 1, 3, 1, { id: 'guild-board', name: 'Hunting board' }], ['statue', 17, 1], ['table', 2, 8, 2, 2],
    ['chair', 1, 8, 1, 1, { dir: 3 }], ['chair', 4, 8, 1, 1, { dir: 1 }], ['dummy', 15, 8, 1, 1], ['dummy', 17, 8, 1, 1], ['barrel', 18, 14], ['crate', 14, 14], ['lamp', 1, 14], ['lamp', 15, 1], ['plant', 1, 5], ['chest', 18, 5]],
  places: [['guild-desk', 9, 3, 0, 'The guild desk', 'work'], ['guild-board', 3, 2, 2, 'The hunting board', 'read'], ['guild-yard', 16, 10, 2, 'The practice floor', 'train']] });

room('smithy', 'Tamsin\'s Forge', 16, 12, 't', { back: 8, light: 0.8,
  things: [['fireplace', 2, 1, 3, 1, { id: 'forge', name: 'The forge' }], ['anvil', 3, 4, 1, 1, { id: 'anvil' }], ['barrel', 1, 2], ['crate', 1, 6], ['crate', 1, 7], ['counter', 8, 4, 5, 1], ['shelf', 9, 1, 3, 1], ['shelf', 13, 1, 2, 1], ['dummy', 13, 8], ['lamp', 14, 10], ['chest', 1, 9]],
  places: [['smithy-forge', 3, 3, 0, 'At the forge', 'work'], ['smithy-counter', 10, 3, 0, 'The smithy counter', 'work']] });

room('store', 'Sabine\'s Sundries', 16, 12, '=', { back: 8, floors: [[6, 6, 5, 3, 'r']],
  things: [['shelf', 2, 1, 4, 1], ['shelf', 7, 1, 4, 1], ['shelf', 12, 1, 3, 1], ['counter', 5, 4, 6, 1], ['stall', 2, 7, 2, 1, { name: 'Bargains' }], ['crate', 13, 7], ['crate', 14, 7], ['barrel', 14, 8], ['mirror', 14, 5], ['lamp', 1, 10], ['plant', 14, 10]],
  places: [['store-counter', 8, 3, 0, 'The store counter', 'work']] });

room('library', 'The Library', 20, 16, '=', { back: 10, light: 0.85, floors: [[7, 9, 6, 4, 'r']],
  things: [['bookcase', 1, 1, 8, 1], ['bookcase', 11, 1, 8, 1], ['bookcase', 2, 4, 5, 1], ['bookcase', 13, 4, 5, 1], ['bookcase', 2, 7, 4, 1], ['bookcase', 14, 7, 4, 1], ['desk', 9, 4, 2, 1, { id: 'library-desk' }],
    ['table', 3, 10, 2, 1], ['chair', 2, 10, 1, 1, { dir: 3 }], ['chair', 5, 10, 1, 1, { dir: 1 }], ['table', 15, 10, 2, 1], ['chair', 14, 10, 1, 1, { dir: 3 }], ['chair', 17, 10, 1, 1, { dir: 1 }], ['easel', 18, 14], ['lamp', 1, 14], ['lamp', 7, 7], ['lamp', 12, 7], ['plant', 1, 12]],
  places: [['library-desk', 9, 3, 0, 'The librarian\'s desk', 'work'], ['library-table1', 2, 10, 3, 'A reading table', 'read'], ['library-table2', 17, 10, 1, 'The table by the window', 'read']] });

room('bathhouse', 'The Bathhouse', 20, 16, 't', { back: 10, light: 0.9,
  walls: [[9, 1, 2, 6]], floors: [[3, 12, 4, 2, 'r']],
  things: [['hot-spring', 2, 2, 5, 4, { id: 'bath1', solid: false }], ['hot-spring', 13, 2, 5, 4, { id: 'bath2', solid: false }], ['counter', 8, 10, 4, 1], ['plant', 1, 1], ['plant', 18, 1], ['lamp', 8, 2], ['lamp', 11, 2], ['bench', 1, 8, 2, 1], ['bench', 17, 8, 2, 1],
    ['mirror', 14, 7], ['mirror', 5, 7], ['wardrobe', 18, 10], ['shelf', 1, 10], ['toilet', 18, 13]],
  places: [['bath-pool1', 4, 3, 0, 'The warm pool', 'bathe'], ['bath-pool2', 15, 3, 0, 'The herb pool', 'bathe'], ['bath-desk', 9, 9, 0, 'The bathhouse desk', 'work']] });

/* ---------- Sunny Meadow, 1-9 ---------- */
{
  const s = sheet('meadow', 'Larkmeadow', '.', { lv: [1, 9] });
  s.border('T', 3).river([[58, 0], [56, 14], [49, 28], [50, 44], [41, 58], [42, 71]], 1.8, '~', 's');
  s.blob(16, 60, 7, 5, '~', { rough: 0.3 });                      // Frog Pond
  gates(s);
  s.path([[40, 3], [38, 16]]).path([[38, 16], [48, 18], [60, 18], [68, 24], [77, 24]]).path([[38, 16], [30, 30], [15, 43], [3, 44]]);
  s.path([[30, 30], [31, 50], [40, 51], [55, 51], [64, 54]]).path([[60, 18], [63, 36], [64, 54]]).path([[31, 50], [22, 56]], ':', 0.6).path([[30, 30], [20, 22], [17, 15]], ':', 0.6);
  s.blob(16, 13, 7, 6, ',').add('tree-big', 15, 9, 3, 3, { name: 'Grandmother Oak' }).add('bench', 15, 14, 2, 1, { solid: false });
  s.blob(64, 56, 7, 6, '.').ring('statue', 64, 56, 5, 4, 7, { name: 'Standing stone' });
  s.blob(28, 59, 5, 6, 'f').blob(49, 9, 4, 4, 'f').blob(9, 31, 5, 4, 'f').blob(66, 38, 5, 4, ',');
  s.add('hut', 67, 34, 3, 2, { name: 'Shepherd\'s hut' }).add('well', 71, 37).add('crate', 70, 34);
  for (let x = 65; x <= 73; x += 2) s.add('fence', x, 41);
  s.river([[74, 0], [73, 20]], 1.8, 'X').river([[74, 29], [75, 50], [72, 71]], 1.6, 'X').add('sign', 71, 22, 1, 1, { text: 'East: the old mine. Closed since spring.' }).add('crate', 73, 22).add('barrel', 73, 26);
  s.add('sign', 36, 17, 1, 1, { text: 'North: Hollowmere. West: the woods.' }).add('portal-stone', 43, 6, 1, 1, { id: 'stone-meadow', name: 'Meadow waystone' });
  s.fish([20, 58], [14, 56], [44, 50], [53, 21]);
  s.grow(',', 0.36, { scale: 8 }).grow('f', 0.24, { scale: 4, on: '.,' }).grow('T', 0.24, { scale: 6, on: '.,', lone: 0.012 }).grow('^', 0, { on: '.,', lone: 0.004 });
  s.done([['dewblob', 12], ['cloverhop', 10], ['leafnib', 9], ['puffcap', 8], ['buzzlet', 8], ['thistletusk', 6]]);
}

/* ---------- Whisperwood, 8-20, with Fernhollow ---------- */
{
  const s = sheet('woods', 'Whisperwood', '.', { lv: [8, 20], safe: [[21, 16, 12]] });
  s.border('T', 4).river([[52, 0], [47, 12], [54, 34], [50, 46], [60, 64], [60, 79]], 1.7, '~', 'm');
  gates(s);
  s.path([[80, 44], [66, 44]]).path([[66, 44], [58, 44], [42, 44]]).path([[42, 44], [32, 56], [30, 76]]).path([[42, 44], [28, 34], [3, 30]]).path([[28, 34], [23, 22]]);
  s.path([[66, 44], [71, 26], [62, 12], [55, 11], [40, 11], [28, 15]], ':', 0.7).path([[66, 44], [70, 60]], 'm', 0.7).path([[32, 56], [15, 60]], ':', 0.7);
  // Fernhollow: a ring of huts around the oldest tree.
  s.blob(21, 16, 13, 10, '.', { rough: 0.2 });
  s.add('tree-big', 19, 10, 4, 4, { id: 'folk-tree', name: 'The Listening Tree' }).place('glade-tree', 21, 14, 0, 'Under the Listening Tree', 'idle');
  s.add('hut', 11, 12, 3, 3, { id: 'hut1', name: 'Willow hut' }).add('bed', 11, 15, 2, 1, { solid: false }).place('glade-hut1', 12, 15, 0, 'The porch of the willow hut', 'sleep');
  s.add('hut', 28, 11, 3, 3, { id: 'hut2', name: 'Round hut' }).place('glade-hut2', 29, 14, 0, 'The round hut', 'sleep', true);
  s.add('brazier', 21, 19, 1, 1, { name: 'The folk fire' }).place('glade-fire', 21, 20, 2, 'By the folk fire', 'sit').add('bench', 18, 19, 2, 1, { solid: false }).add('bench', 23, 19, 2, 1, { solid: false });
  s.ring('plant', 21, 16, 10, 7.4, 9).add('instrument', 17, 17).add('portal-stone', 26, 20, 1, 1, { id: 'stone-woods', name: 'Fernhollow waystone' });
  // Old Mossback's hollow, a mushroom ring, a fallen watchtower and a woodcutter's camp.
  s.blob(71, 64, 8, 7, 'm').ring('grave', 71, 64, 5, 4.4, 5, { name: 'Clawed stump' });
  s.ruin(8, 57, 8, 7, 't', { doors: [[15, 60], [15, 59], [15, 61]], decay: 0.35 }).add('chest', 10, 59).add('statue', 9, 61);
  s.blob(70, 24, 5, 4, 'f').blob(46, 58, 5, 4, ',').add('tree-big', 45, 56, 2, 2).blob(40, 26, 5, 4, '.').add('tent', 39, 24, 3, 2).add('crate', 43, 25).add('barrel', 43, 26);
  s.add('sign', 44, 42, 1, 1, { text: 'West: Fernhollow. South: the sea. Do not feed the bear.' });
  s.fish([48, 14], [54, 30], [52, 48], [60, 70]);
  s.grow('^', 0, { lone: 0.008 }).grow('T', 0.47, { scale: 5, lone: 0.06 }).grow(',', 0.45, { scale: 6 }).grow('f', 0.2, { scale: 3, on: '.,' });
  s.done([['thistletusk', 5], ['barkling', 9], ['brasswing', 9], ['briarwolf', 10], ['hushowl', 8], ['silkstalker', 9], ['old-mossback', 1, 71, 64]]);
}

/* ---------- Dungeons ----------
 * Rooms are [x, y, w, h]; `ways` join them by number with corridors that turn once. */
function dungeon(s, floor, rooms, ways, { cave = false, wide = 3 } = {}) {
  s.rect(0, 0, s.w, s.h, 'X', false);
  const middle = ([x, y, w, h]) => [Math.round(x + w / 2), Math.round(y + h / 2)];
  for (const [a, b] of ways) {
    const [ax, ay] = middle(rooms[a]), [bx, by] = middle(rooms[b]);
    if (cave) s.trace([[ax, ay], [bx, by]], (x, y) => 1.1 + 1.2 * s.noise(x, y, 4), (x, y) => { if (x > 0 && y > 0 && x < s.w - 1 && y < s.h - 1) s.put(x, y, floor); }, 0.14);
    else s.rect(Math.min(ax, bx) - 1, ay - 1, Math.abs(ax - bx) + wide, wide, floor, false).rect(bx - 1, Math.min(ay, by) - 1, wide, Math.abs(ay - by) + wide, floor, false);
  }
  for (const [x, y, w, h] of rooms) {
    if (cave) s.blob(x + w / 2, y + h / 2, w / 2 + 1, h / 2 + 1, floor, { rough: 0.45, lock: false });
    else s.rect(x, y, w, h, floor, false);
  }
  return s;
}
{
  const s = sheet('mine', 'The Old Mine', 'c', { lv: [10, 22], light: 0.3, wall: 'X' });
  const rooms = [[3, 25, 11, 10], [18, 22, 15, 14], [16, 5, 17, 11], [40, 4, 17, 13], [38, 24, 17, 15], [15, 43, 17, 12], [39, 45, 15, 11], [58, 23, 13, 17]];
  dungeon(s, 'c', rooms, [[0, 1], [1, 2], [2, 3], [1, 4], [1, 5], [5, 6], [6, 4], [3, 4], [4, 7]], { cave: true });
  gates(s, 'c').rect(3, 29, 6, 3, 'c');
  s.blob(47, 31, 5.5, 4, '~', { rough: 0.2 }).path([[38, 27], [57, 27]], 'c', 1).path([[57, 27], [64, 31]], 'c', 1).path([[40, 35], [55, 36]], 'c', 1);        // the black lake and the shelf around it
  s.path([[6, 30], [25, 29]], '=', 0.4).path([[25, 29], [24, 12]], '=', 0.4).path([[25, 29], [23, 48]], '=', 0.4);                       // boards where the carts ran
  for (const [x, y] of [[7, 27], [21, 25], [30, 33], [20, 8], [29, 13], [44, 7], [53, 13], [20, 46], [28, 52], [43, 48], [50, 53], [60, 26], [60, 37], [68, 26], [68, 37]]) s.add('brazier', x, y);
  s.add('wreck', 27, 25, 2, 2, { name: 'Broken cart' }).add('crate', 41, 47).add('crate', 42, 47).add('barrel', 41, 49).add('chest', 51, 47).add('barrel', 10, 27).add('sign', 8, 32, 1, 1, { text: 'Hard hats must be worn. The rest of you is your own business.' });
  s.fish([46, 28], [47, 34]).grow('^', 0, { lone: 0.025 });
  s.done([['soot-bat', 12], ['pebblet', 10], ['glowgrub', 9], ['rustjaw', 10], ['pickbone', 10], ['gravelmaw', 1, 64, 31]]);
}

/* ---------- Gullrest Shore, 18-30, with the merfolk cove ---------- */
{
  const s = sheet('shore', 'Gullrest Shore', 's', { lv: [18, 30], wall: '^', safe: [[69, 35, 9]] });
  s.border('^', 2.5);
  s.each((x, y) => {
    const coast = 52 + 6 * s.noise(x, 0, 14) - Math.max(0, x - 58) * 0.35, east = 77 + 3 * s.noise(0, y, 9);
    if (y > coast || x > east && y > 20) s.put(x, y, '~');
    else if (y < 17 + 5 * s.noise(x, 3, 11)) s.put(x, y, s.g[y][x] === '^' ? 'T' : '.');
  });
  gates(s);
  s.path([[30, 3], [32, 15], [27, 30]]).path([[27, 30], [3, 30]]).path([[27, 30], [45, 36], [64, 36]]).path([[27, 30], [24, 46]]);
  s.rect(23, 46, 3, 18, 'b').rect(18, 61, 13, 3, 'b').add('barrel', 19, 62).add('crate', 29, 62).add('lamp', 18, 61).add('lamp', 30, 61).add('hut', 27, 44, 3, 2, { name: 'Net shed' });
  // The cove: a crescent of rocks around a still pool.
  s.blob(68, 36, 9, 8, 's', { rough: 0.15 }).blob(70, 37, 4, 3.4, '~', { rough: 0.2 }).ring('plant', 66, 34, 6, 5, 5);
  s.place('cove-pool', 65, 37, 3, 'The merfolk pool', 'bathe').rect(65, 36, 1, 3, 's').rect(70, 31, 4, 2, 't').add('statue', 74, 31, 1, 1, { name: 'Tide queen, worn smooth' }).place('cove-rocks', 71, 32, 0, 'The singing rocks', 'sit');
  s.add('wreck', 44, 46, 7, 3, { name: 'The Patient Margaret' }).add('crate', 43, 50).add('barrel', 52, 48).add('chest', 48, 50);
  s.blob(12, 42, 4, 3, '~').blob(38, 43, 2.6, 2, '~').blob(56, 46, 3, 2, '~');                                                     // tide pools
  s.ruin(54, 10, 9, 8, 't', { doors: [[58, 17], [57, 17], [59, 17]], decay: 0.25 }).add('statue', 58, 12, 1, 1, { name: 'A lighthouse keeper\'s lamp' }).path([[58, 18], [54, 34]], ':', 0.7);
  s.add('portal-stone', 35, 6, 1, 1, { id: 'stone-shore', name: 'Shore waystone' }).add('sign', 25, 28, 1, 1, { text: 'West: sand, then more sand. East: mind the singing.' }).add('tent', 14, 24, 3, 2).add('brazier', 16, 27);
  s.fish([22, 55], [26, 60], [24, 65], [68, 39], [12, 45], [60, 48], [40, 55]);
  s.grow(',', 0.4, { on: '.' }).grow('f', 0.2, { on: '.', scale: 4 }).grow('T', 0.26, { on: '.,', scale: 5, lone: 0.03 }).grow('T', 0, { on: 's', lone: 0.006 }).grow(',', 0.16, { on: 's', scale: 4 }).grow('^', 0.13, { on: 's', scale: 4, lone: 0.008 });
  s.done([['tidepincer', 11], ['brinegull', 9], ['skipfin', 10], ['jellybell', 9], ['kelp-viper', 11]]);
}

/* ---------- The Glass Desert, 28-42, with an oasis camp and the way down to the crypt ---------- */
{
  const s = sheet('desert', 'The Glass Desert', 's', { lv: [28, 42], wall: '^', safe: [[23, 52, 13]] });
  s.border('X', 3.5);
  gates(s);
  s.path([[84, 30], [66, 32]]).path([[66, 32], [54, 18], [50, 3]]).path([[66, 32], [46, 40], [32, 48]]).path([[66, 32], [70, 48], [66, 57]]).path([[46, 40], [28, 26], [17, 20]], ':', 0.6);
  // Oasis.
  s.blob(24, 53, 14, 11, '.', { rough: 0.25 }).blob(23, 57, 6, 4, '~', { rough: 0.25 }).ring('plant', 23, 56, 9, 6, 7);
  s.add('tent', 14, 46, 4, 3, { id: 'tent1', name: 'Blue tent' }).add('rug', 15, 49, 3, 2).place('oasis-tent1', 16, 49, 0, 'The mat outside the blue tent', 'sit').add('tent', 28, 44, 4, 3, { id: 'tent2', name: 'Red tent' }).place('oasis-tent2', 30, 47, 0, 'The red tent', 'sleep', true);
  s.rect(30, 57, 1, 1, 's').place('oasis-pool', 30, 57, 1, 'The oasis pool', 'bathe').add('stall', 22, 47, 3, 1, { name: 'Pell\'s stall' }).place('oasis-stall', 23, 46, 0, 'Pell\'s stall', 'work');
  s.add('brazier', 25, 50).add('rug', 26, 50, 3, 2).add('portal-stone', 34, 51, 1, 1, { id: 'stone-desert', name: 'Oasis waystone' }).add('barrel', 20, 46);
  // The crypt door: a sunken court with a stair in the middle.
  s.ruin(58, 56, 17, 13, 't', { doors: [[65, 56], [66, 56], [67, 56]], decay: 0.18 }).add('statue', 61, 59).add('statue', 71, 59).add('brazier', 64, 61).add('brazier', 68, 61).add('grave', 61, 65).add('grave', 71, 65);
  s.rect(63, 63, 7, 2, 'X').rect(66, 63, 1, 1, 't').portals.push({ x: 66, y: 63, w: 1, h: 1, to: arrival('crypt', 'S', 32) });
  // Old kings, buried to the chin, a dry river, and mesas.
  s.ruin(9, 13, 10, 8, 't', { doors: [[18, 19], [18, 18], [18, 20]], decay: 0.45 }).add('statue', 12, 15, 2, 2, { name: 'A buried king' }).add('chest', 16, 14);
  s.river([[0, 66], [30, 70], [52, 62], [50, 79]], 1.8, 'm').add('wreck', 40, 65, 4, 2, { name: 'A boat, somehow' });
  s.blob(38, 18, 7, 5, 'X').blob(76, 14, 6, 5, 'X').blob(12, 34, 6, 4, 'X').blob(80, 48, 4, 7, 'X').blob(52, 52, 4, 3, 'X').blob(72, 24, 3, 2, 'X');
  s.add('sign', 64, 30, 1, 1, { text: 'North: marsh. South-west: water. South: do not.' });
  s.fish([28, 57], [23, 53]);
  s.grow('^', 0.14, { scale: 4, lone: 0.012 }).grow('.', 0.16, { scale: 5 }).grow('T', 0, { on: '.', lone: 0.05 });
  s.done([['cactling', 11], ['glasstail', 11], ['dustjackal', 11], ['sunscale', 9], ['burrowmaw', 8]]);
}

/* ---------- The Drowned Crypt, 35-50 ---------- */
{
  const s = sheet('crypt', 'The Sunken Crypt', 't', { lv: [35, 50], light: 0.25, wall: 'X' });
  const rooms = [[25, 52, 14, 9], [5, 46, 14, 11], [45, 46, 14, 11], [22, 33, 20, 13], [4, 28, 13, 12], [47, 28, 13, 12], [22, 18, 20, 10], [4, 8, 12, 12], [48, 8, 12, 12], [20, 2, 24, 13]];
  dungeon(s, 't', rooms, [[0, 3], [0, 1], [0, 2], [3, 4], [3, 5], [4, 1], [5, 2], [3, 6], [6, 7], [6, 8], [6, 9]]);
  s.gate('S', 32, { map: 'desert', x: 66, y: 60 }, 't');
  for (const x of [25, 29, 34, 38]) for (const y of [35, 42]) s.put(x, y, 'X', true);                     // pillars
  for (const x of [23, 28, 35, 40]) for (const y of [4, 12]) s.put(x, y, 'X', true);
  for (const [x, y] of [[7, 48], [10, 48], [13, 48], [7, 52], [10, 52], [13, 52], [47, 48], [50, 48], [53, 48], [47, 54], [50, 54], [53, 54]]) s.add('grave', x, y);
  s.blob(10, 34, 3.4, 3, '~', { rough: 0.2 }).rect(26, 20, 12, 1, 'r').rect(31, 14, 2, 30, 'r').add('altar', 30, 3, 4, 1, { name: 'The cracked bell' });
  for (const [x, y] of [[27, 54], [37, 54], [24, 38], [40, 38], [23, 22], [41, 22], [6, 10], [14, 10], [50, 10], [58, 10], [21, 7], [43, 7], [49, 30], [58, 38]]) s.add('brazier', x, y);
  s.add('chest', 5, 13).add('chest', 58, 13).add('statue', 9, 9).add('statue', 54, 9).add('altar', 51, 33, 3, 1).add('pew', 50, 36, 5, 1, { solid: false }).add('bookcase', 49, 28, 4, 1);
  s.done([['rattlebones', 14], ['candle-wisp', 10], ['tomb-eye', 11], ['hollowplate', 11], ['knellmourn', 1, 32, 7]]);
}

/* ---------- Sallow Marsh, 42-56 ---------- */
{
  const s = sheet('marsh', 'Sallow Marsh', 'm', { lv: [42, 56], light: 0.85, safe: [[63, 14, 8]] });
  s.border('T', 3.5).grow('~', 0.36, { scale: 6 });
  s.river([[0, 20], [22, 26], [44, 18], [66, 26], [83, 14]], 1.9);
  gates(s);
  s.path([[80, 36], [62, 38], [48, 40]], '=', 0.8, '=').path([[48, 40], [50, 58], [50, 72]], '=', 0.8, '=').path([[48, 40], [30, 32], [26, 14], [26, 3]], '=', 0.8, '=');
  s.path([[62, 38], [63, 20]], '=', 0.6, '=').path([[50, 58], [30, 60], [18, 56]], ':', 0.7).path([[30, 32], [12, 40], [18, 56]], ':', 0.7).path([[50, 58], [70, 62], [72, 50], [62, 38]], ':', 0.7);
  // Morwen's hut.
  s.blob(63, 15, 9, 6, '.', { rough: 0.2 }).add('hut', 61, 10, 4, 3, { id: 'marsh-hut', name: 'Morwen\'s hut' }).place('marsh-hut-in', 63, 13, 0, 'Inside the marsh hut', 'sleep', true).rect(63, 13, 1, 4, ':');
  s.add('cauldron', 60, 15, 1, 1, { id: 'marsh-cauldron' }).place('marsh-hut', 61, 15, 1, 'By the cauldron', 'work').add('lamp', 66, 13).add('crop', 57, 14).add('crop', 57, 16).add('crop', 58, 17).add('fence', 67, 16).add('fence', 68, 16);
  s.add('portal-stone', 67, 18, 1, 1, { id: 'stone-marsh', name: 'Marsh waystone' });
  // A church the water took, and a tree the storm did.
  s.ruin(10, 52, 12, 10, 't', { doors: [[21, 57], [21, 56], [21, 58], [15, 52], [14, 52]], decay: 0.35 }).add('altar', 12, 56, 1, 2).add('grave', 23, 57).add('grave', 24, 60).add('grave', 9, 64);
  s.blob(40, 50, 5, 4, '.').add('tree-big', 38, 47, 4, 3, { name: 'The hanging willow' }).blob(70, 62, 5, 4, ',').blob(10, 40, 5, 4, ',').add('wreck', 72, 64, 3, 2, { name: 'Sunk punt' });
  s.add('sign', 46, 42, 1, 1, { text: 'Keep to the boards. The boards are keeping to you.' });
  s.fish([60, 22], [48, 46], [24, 30], [68, 40], [30, 62]);
  s.grow('T', 0.26, { scale: 4, lone: 0.05 }).grow(',', 0.42, { scale: 5 }).grow('.', 0.3, { scale: 6 }).grow('f', 0.14, { scale: 3, on: '.,' });
  s.done([['bogbelcher', 11], ['gloomcap', 11], ['mirejaw', 10], ['snarevine', 10], ['drownwood', 9]]);
}

/* ---------- The Longwinter, 54-70, with the hot spring lodge ---------- */
{
  const s = sheet('snowfield', 'The Longwinter', 'n', { lv: [54, 70], wall: '^', safe: [[70, 53, 13]] });
  s.border('X', 4).blob(28, 52, 15, 11, 'i', { rough: 0.3 });                                                         // the frozen lake
  s.river([[28, 42], [34, 26], [30, 12], [32, 0]], 1.6, 'i');
  gates(s, 'n');
  s.path([[40, 80], [44, 66], [52, 56]], ':').path([[52, 56], [56, 36], [60, 20], [60, 3]], ':').path([[56, 36], [40, 32], [22, 24]], ':', 0.8).path([[52, 56], [60, 57]], ':');
  // The lodge is walked into, not entered: boards, walls and three doorways.
  s.rect(60, 46, 17, 13, 'X').rect(61, 47, 15, 11, '=').rect(60, 56, 1, 3, '=').rect(60, 57, 1, 1, '=').rect(61, 51, 10, 1, 'X').rect(66, 47, 1, 4, 'X').rect(71, 47, 1, 5, 'X').rect(63, 51, 1, 1, '=').rect(68, 51, 1, 1, '=').rect(76, 53, 1, 3, '=');
  s.add('bed', 61, 47, 2, 2, { solid: false }).add('wardrobe', 65, 47).add('bed', 67, 47, 2, 2, { solid: false }).add('chest', 70, 47);
  s.place('lodge-room1', 62, 48, 0, 'The first lodge room', 'sleep').place('lodge-room2', 68, 50, 0, 'The second lodge room', 'sleep', true);
  s.add('stove', 73, 47, 2, 1).add('counter', 72, 50, 2, 1).add('barrel', 75, 50).add('fireplace', 65, 52, 2, 1, { id: 'lodge-fire' }).place('lodge-hearth', 65, 54, 2, 'The lodge hearth', 'sit').rect(63, 54, 5, 2, 'r').add('chair', 65, 54, 1, 1, { solid: false, dir: 2 }).add('chair', 67, 54, 1, 1, { solid: false, dir: 2 });
  s.add('table', 71, 54, 2, 1).add('chair', 70, 54, 1, 1, { solid: false, dir: 3 }).add('chair', 73, 54, 1, 1, { solid: false, dir: 1 }).add('lamp', 61, 52).add('lamp', 75, 57);
  s.blob(80, 53, 5, 6, 'n', { rough: 0.1 }).rect(77, 53, 2, 3, ':').add('hot-spring', 79, 51, 4, 5, { id: 'lodge-pool', solid: false }).place('lodge-spring', 80, 53, 1, 'The hot spring', 'bathe').add('lamp', 78, 50).add('lamp', 78, 57);
  s.add('portal-stone', 58, 54, 1, 1, { id: 'stone-snowfield', name: 'Lodge waystone' }).add('sign', 54, 54, 1, 1, { text: 'Lodge: hot water, hot food, wipe your paws.' });
  // Rimewing's shelf.
  s.blob(18, 20, 12, 10, 'X', { rough: 0.15 }).blob(18, 20, 9.5, 7.5, 'i', { rough: 0.2 }).path([[32, 29], [24, 24], [18, 20]], 'n', 1.2).add('statue', 12, 17, 1, 1, { name: 'A frozen hunter\'s cairn' }).add('grave', 14, 24).add('grave', 23, 16);
  s.blob(24, 50, 2, 1.6, '~').blob(34, 56, 2, 1.6, '~').add('tent', 19, 58, 2, 2, { name: 'Ice fisher\'s tent' }).add('crate', 22, 59);
  s.river([[44, 12], [48, 28]], 1.6, 'X').river([[66, 24], [84, 30]], 1.8, 'X').river([[60, 70], [80, 66]], 1.6, 'X').river([[10, 34], [10, 48]], 1.4, 'X');
  s.ruin(68, 8, 11, 9, 't', { doors: [[68, 12], [68, 13], [68, 11]], decay: 0.35 }).add('brazier', 74, 12).path([[60, 14], [68, 12]], ':', 0.6);
  s.fish([24, 50], [34, 56]);
  s.grow('T', 0.27, { scale: 5, lone: 0.03 }).grow('^', 0.1, { scale: 4, lone: 0.006 }).grow('i', 0.12, { scale: 6 });
  s.done([['mantlehare', 12], ['rimefang', 12], ['shagback', 9], ['shardling', 11], ['rimewing', 1, 17, 20]]);
}

/* ---------- The ruins of Aurelin, 68-84 ---------- */
{
  const s = sheet('ruins', 'The Ruins of Aurelin', '.', { lv: [68, 84], light: 0.95 });
  s.border('T', 3).rect(0, 49, 80, 4, '~', false);                                                            // the king's canal
  gates(s, 't');
  s.rect(38, 3, 5, 74, 't').rect(12, 30, 57, 4, 't').rect(12, 63, 57, 3, 't').rect(12, 18, 3, 48, 't').rect(66, 18, 3, 48, 't').rect(12, 18, 57, 2, 't');
  for (const [x, w] of [[38, 5], [12, 3], [66, 3]]) s.rect(x, 48, w, 6, 'b');
  // Plaza with the headless king.
  s.blob(40, 32, 11, 9, 't', { rough: 0.12 }).add('statue', 39, 31, 3, 3, { name: 'The king with no face' }).ring('lamp', 40, 32, 7, 6, 8);
  const broken = [[17, 21, 11, 8, [[22, 28], [23, 28]]], [52, 21, 11, 8, [[57, 28], [58, 28]]], [17, 36, 12, 10, [[22, 36], [23, 36]]], [51, 36, 13, 10, [[57, 36], [58, 36]]],
    [18, 55, 10, 7, [[22, 61], [23, 61]]], [52, 55, 11, 7, [[57, 61], [58, 61]]], [20, 67, 12, 7, [[25, 67], [26, 67]]], [48, 67, 13, 7, [[54, 67], [55, 67]]], [18, 6, 13, 10, [[24, 15], [25, 15]]], [50, 6, 13, 10, [[56, 15], [57, 15]]]];
  for (const [x, y, w, h, doors] of broken) s.ruin(x, y, w, h, 't', { doors, decay: 0.3 });
  s.rect(24, 16, 2, 2, 't').rect(56, 16, 2, 2, 't').rect(22, 34, 2, 2, 't').rect(57, 34, 2, 2, 't').rect(22, 29, 2, 1, 't').rect(57, 29, 2, 1, 't').rect(22, 62, 2, 1, 't').rect(57, 62, 2, 1, 't').rect(25, 66, 2, 1, 't').rect(54, 66, 2, 1, 't');
  s.add('bookcase', 19, 8, 3, 1).add('bookcase', 23, 8, 3, 1).add('desk', 21, 11, 2, 1).add('altar', 55, 8, 3, 1).add('chest', 60, 9).add('stage', 54, 40, 5, 3, { solid: false }).add('fountain', 22, 40, 2, 2).add('chest', 27, 69).add('anvil', 60, 57).add('wreck', 20, 57, 3, 2, { name: 'Fallen carriage' });
  for (const [x, y] of [[37, 10], [43, 10], [37, 22], [43, 22], [37, 44], [43, 44], [37, 58], [43, 58], [37, 70], [43, 70]]) s.add('statue', x, y, 1, 1, { name: 'A king of Aurelin' });
  s.add('portal-stone', 45, 73, 1, 1, { id: 'stone-ruins', name: 'Aurelin waystone' }).add('sign', 36, 6, 1, 1, { text: 'The words are gone. The scratches under them say: turn back.' });
  s.fish([30, 50], [50, 52], [10, 50]);
  s.grow(',', 0.42, { scale: 6 }).grow('T', 0.27, { scale: 4, on: '.,', lone: 0.03 }).grow('f', 0.24, { scale: 3, on: '.,' }).grow('^', 0, { on: '.,', lone: 0.02 });
  s.done([['sentry-stone', 11], ['glyph-hawk', 11], ['storm-core', 11], ['ivory-prowler', 12]]);
}

/* ---------- Nightfall Keep, 82-99 ---------- */
{
  const s = sheet('keep', 'The Hungry Keep', 't', { lv: [82, 99], light: 0.25, wall: 'X' });
  const rooms = [[26, 65, 20, 9], [18, 45, 36, 16], [3, 46, 12, 14], [57, 46, 12, 14], [27, 28, 18, 13], [4, 27, 18, 13], [50, 27, 18, 13], [4, 7, 15, 14], [53, 7, 15, 14], [23, 3, 26, 19]];
  dungeon(s, 't', rooms, [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5], [4, 6], [2, 5], [3, 6], [5, 7], [6, 8], [4, 9]]);
  gates(s, 't');
  s.blob(27, 53, 5, 4, '~', { rough: 0.15 }).blob(45, 53, 5, 4, '~', { rough: 0.15 });                                 // black pools in the court
  s.rect(35, 6, 3, 68, 'r').rect(22, 33, 28, 2, 'r');
  for (const x of [26, 31, 41, 46]) for (const y of [7, 12, 17]) s.put(x, y, 'X', true);
  for (const x of [30, 42]) for (const y of [30, 38]) s.put(x, y, 'X', true);
  s.add('altar', 34, 4, 5, 1, { name: 'The empty hearth' }).add('statue', 32, 4).add('statue', 40, 4);
  for (const [x, y] of [[28, 67], [44, 67], [33, 47], [39, 47], [33, 58], [39, 58], [28, 34], [44, 32], [24, 5], [47, 5], [24, 20], [47, 20], [33, 10], [39, 10], [33, 16], [39, 16]]) s.add('brazier', x, y);
  for (const y of [48, 51, 54, 57]) s.add('bed', 3, y, 2, 1).add('bed', 13, y, 2, 1);
  s.add('shelf', 59, 46, 3, 1).add('shelf', 64, 46, 3, 1).add('dummy', 60, 52).add('dummy', 65, 52).add('anvil', 62, 56).add('table', 9, 32, 7, 2).add('chair', 8, 32, 1, 1, { solid: false, dir: 3 }).add('chair', 16, 33, 1, 1, { solid: false, dir: 1 });
  s.add('bookcase', 54, 27, 5, 1).add('bookcase', 61, 27, 5, 1).add('desk', 58, 32, 2, 1).add('cauldron', 10, 12).add('crate', 5, 8).add('crate', 6, 8).add('chest', 17, 8).add('grave', 57, 10).add('grave', 60, 10).add('grave', 63, 10).add('chest', 66, 8);
  s.done([['emberling', 11], ['ashplate', 13], ['nightscale', 12], ['gravewing', 13], ['vhorrak', 1, 36, 9]]);
}
