/** Maps drawn small: one picture of the ground per map, kept, with the moving things put on top. */
import { alive } from '../state.js';
import { MONSTERS } from '../data/monsters.js';
import { MAPS, PLACES } from '../data/maps.js';

const CELL = 4;
const TILES = { '.': '#9ab765', ',': '#86a656', f: '#b5bf72', ':': '#d8bd84', '#': '#c2b59c', '=': '#b98d5b', s: '#ead29a', n: '#f1f3f0', i: '#c5e2ea', m: '#8e7d56', c: '#897a6a', t: '#b3a893', r: '#a8604f', '~': '#6aa3bd', X: '#51443a', T: '#4f7a45', '^': '#83796d', b: '#a8794a', o: '#9b7146' };
const THINGS = { house: '#8a4a38', hut: '#8a5a3a', tent: '#c98a4a', 'tree-big': '#3f6a3a', fountain: '#6aa3bd', 'hot-spring': '#8fc8d8', stall: '#c8693c', wreck: '#7a5a3a', 'portal-stone': '#2a7078' };
const drawn = {};

/** The still part of a map, CELL pixels to a cell. */
function ground(id) {
  if (drawn[id]) return drawn[id];
  const map = MAPS[id], canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  canvas.width = map.w * CELL;
  canvas.height = map.h * CELL;
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    c.fillStyle = TILES[map.ground[y][x]] ?? '#6a5f52';
    c.fillRect(x * CELL, y * CELL, CELL, CELL);
  }
  for (const o of map.objects) {
    const colour = THINGS[o.type] ?? (map.indoor && o.type !== 'rug' ? '#7a5638' : null);
    if (!colour) continue;
    c.fillStyle = colour;
    c.fillRect(o.x * CELL + 0.5, o.y * CELL + 0.5, (o.w ?? 1) * CELL - 1, (o.h ?? 1) * CELL - 1);
  }
  return (drawn[id] = canvas);
}

export const DOTS = { you: '#ffffff', person: '#2f8f98', love: '#d9487a', friend: '#4f9a4a', feral: '#d2352a', calm: '#f0b429', gate: '#ffe08a' };

/** Draws the map with everyone on it. `view` = { x, y, k }: the cell in the top left corner and pixels to a cell. */
export function drawMap(canvas, S, { x, y, k }) {
  const c = canvas.getContext('2d'), id = S.player.map, map = MAPS[id], sharp = canvas.width / parseFloat(canvas.style.width);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#2b1d14';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.imageSmoothingEnabled = k < CELL;
  c.drawImage(ground(id), -x * k, -y * k, map.w * k, map.h * k);
  const dot = (a, colour, r) => {
    const px = (a.x - x) * k, py = (a.y - y) * k;
    c.beginPath(); c.arc(px, py, r + 1, 0, 7); c.fillStyle = '#2b1d14'; c.fill();
    c.beginPath(); c.arc(px, py, r, 0, 7); c.fillStyle = colour; c.fill();
  };
  for (const g of map.portals) {
    const px = (g.x + (g.w ?? 1) / 2 - x) * k, py = (g.y + (g.h ?? 1) / 2 - y) * k;
    c.save(); c.translate(px, py); c.rotate(Math.PI / 4);
    c.fillStyle = '#2b1d14'; c.fillRect(-4.5, -4.5, 9, 9); c.fillStyle = DOTS.gate; c.fillRect(-3, -3, 6, 6); c.restore();
  }
  for (const m of S.mobs) if (alive(m)) dot(m, MONSTERS[m.type].mood === 'feral' || m.angry ? DOTS.feral : DOTS.calm, MONSTERS[m.type].boss ? 4.5 : 2);
  for (const p of Object.values(S.people)) if (p.map === id && !p.hidden) dot(p, S.party.includes(p.id) ? DOTS.friend : S.social[p.id]?.love >= 30 ? DOTS.love : DOTS.person, 2.6);
  // Where someone is waiting for him
  const { date, wedding } = S.social.town, spot = PLACES[date ? date.place : wedding ? 'chapel-altar' : null];
  if (spot?.map === id) { c.beginPath(); c.arc((spot.x + 0.5 - x) * k, (spot.y + 0.5 - y) * k, 9, 0, 7); c.lineWidth = 3.5; c.strokeStyle = '#2b1d14'; c.stroke(); c.lineWidth = 2; c.strokeStyle = '#ff9ec0'; c.stroke(); }
  const p = S.player, px = (p.x - x) * k, py = (p.y - y) * k;
  c.save();
  c.translate(px, py);
  c.rotate([Math.PI, -Math.PI / 2, 0, Math.PI / 2][p.dir] ?? 0);
  c.beginPath(); c.moveTo(0, -6.5); c.lineTo(5, 5); c.lineTo(0, 2.5); c.lineTo(-5, 5); c.closePath();
  c.lineWidth = 2.5; c.strokeStyle = '#2b1d14'; c.stroke(); c.fillStyle = DOTS.you; c.fill();
  c.restore();
}
