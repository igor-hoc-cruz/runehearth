# Runehearth

A life and adventure game seen from above: a town where people live their own days, and a wild world with classes, skills and monsters.
Plain JavaScript, no libraries, no internet needed. All names, words and pictures are original.

## Play

Online: https://igor-hoc-cruz.github.io/runehearth/

On this computer: double-click `Play Runehearth.bat`. It opens http://localhost:5749/ in the browser; keep the black window open while you play.
The game saves itself every 20 seconds in that browser. Use the menu to export a save to a file and bring it back later.

| Key | What it does |
|---|---|
| Click or tap | Walk, talk, attack, pick up, use |
| W A S D, arrows | Walk |
| 1 to 0 | Hotbar |
| F | Attack the nearest monster that is already hostile |
| X | Sit and rest |
| Space | Pause |
| C K B L R J M O | Character, skills, bag, life, people, quests, map, party |

## How it is built

| Folder | Holds |
|---|---|
| `js/data/` | Content: classes, skills, items, monsters, maps, quests, people and their lines |
| `js/rules/` | Combat, daily life, relationships |
| `js/world.js` | The living world: moving, spawning, schedules, quests, saving format |
| `js/main.js` | The loop, mouse, keys and touch |
| `js/art.js`, `js/render.js` | The pictures |
| `js/ui.js`, `js/ui/`, `js/sound.js` | Screens and sound |

`DESIGN.md` holds the fixed rules and the contract between the parts.

## Check it

- All tests: `npm test` in this folder.
- How every class fares: `node test/balance.mjs 240`, or `node test/balance.mjs 240 knight,wizard`.
- Everything that is drawn: http://localhost:5749/dev/look.html
- From the browser console: `RUNEHEARTH.run(60)` plays a minute at once.

## Put a new version online

`python release.py <folder>` writes the built game into a checkout of the `gh-pages` branch. Commit and push that branch; GitHub shows it a minute later.
