/** Run with: node test/ui.test.mjs. What can be checked without a page: the tunes. */
import assert from 'node:assert/strict';
import { THEMES, readTune } from '../js/sound.js';

for (const [name, t] of Object.entries(THEMES)) {
  assert.equal(t.pattern.length, t.beat, `${name}: a pattern fills a bar`);
  for (const [i, part] of ['a', 'b'].entries()) {
    const notes = readTune(t[part]);
    assert.equal(notes.reduce((n, x) => n + x.long, 0), t.beat * 8, `${name} ${part}: eight bars`);
    assert.equal(t.chords[i].length, 8, `${name} ${part}: a chord for each bar`);
    let at = 0;
    for (const n of notes) {
      if (at % t.beat === 0 && n.step !== null) assert.ok([0, 2, 4].includes((((n.step - t.chords[i][at / t.beat]) % 7) + 7) % 7), `${name} ${part}, bar ${at / t.beat + 1}: starts outside its chord`);
      at += n.long;
    }
  }
}
console.log('ui: the tunes are in order');
