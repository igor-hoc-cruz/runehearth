# Runehearth: design and contract

A top-down life sim with old-school class-based combat, in the browser. Plain JavaScript modules, no libraries, no build.
Systems follow Ragnarok Online before its renewal (stats, classes, skill trees, elements, cards, refining) and The Sims 3
(needs, moodlets, traits, wishes, relationships, dates, marriage). **All names, art, text and monsters are our own.**

## Fixed rules from the owner
1. The player is a human man.
2. **Feral** monsters (`mood: 'feral'`) attack on sight, always.
3. **Calm** monsters (`mood: 'calm'`) never start a fight. Attacked or provoked, they fight back.
4. **Humanoid** monsters are always friendly. They are People, never mobs, and can't be attacked.
5. Every woman, human or not, is a love interest. Every person in the game is an adult (20 or older) and it shows in how
   they look, talk and live. She has her own taste and can say no. Intimacy is a kiss or a fade to black, never described or drawn.

## Files and who writes them
| File | What | Owner |
|---|---|---|
| `js/state.js` | clock, chance, finding actors, hostility, events | coordinator (done) |
| `js/world.js`, `js/main.js` | movement, paths, monster and companion behaviour, spawns, portals, loot, schedules, saving, input | coordinator |
| `js/data/items.js`, `monsters.js`, `maps.js`, `quests.js` | content | A |
| `js/data/classes.js`, `skills.js`, `js/rules/combat.js` | classes, skill trees, fighting | B |
| `js/data/people.js`, `talk.js`, `js/rules/life.js`, `social.js` | people, needs, relationships | C |
| `js/render.js`, `js/art.js`, `dev/look.html` | everything drawn | D |
| `index.html`, `style.css`, `js/ui.js`, `js/sound.js` | screens and sound | E (later) |
| `test/<part>.test.mjs` | `npm test`; each owner tests their own part | everyone |

Never write in another owner's file. If the contract is wrong or missing something, say so in your report.
Rules run in Node: no DOM in `js/data`, `js/rules`, `js/state.js` or `js/world.js`. All chance goes through `rand(S)`.
Code style: short header per file, readable names, comments only for the why.

## Time
Steps of `DT` = 0.05 s. `S.clock` is seconds played. One second is one world minute, so a day is 24 minutes at 1x.
Faster speeds run more steps per frame. Durations and `until` values are in `S.clock` seconds.

## The save, `S` (plain JSON only: no functions, classes, Maps or undefined)
```js
S = {
  v: 1, seed, clock, nextId,
  player: Actor, people: { [id]: Person }, mobs: [Mob],   // mobs only exist on the player's map
  party: [personId],                                      // at most 2 companions
  bag: { [itemId]: count }, gear: { [uid]: { item, refine: 0, cards: [] } }, coins,
  drops: [{ id, item, n, x, y, until }], zones: [Zone],   // zones: ground skills, owned by combat.js
  quests: { [id]: { stage, count, done } }, flags: {}, home: { furniture: [{ item, x, y, dir }] },
  life: {},   // owned by life.js: needs, moodlets, traits, wishes, life skills, career, current act
  social: {}, // owned by social.js: one record per person
  fx: [],     // events for the page, emptied every frame, never saved
}
Actor = { id, kind: 'player'|'person'|'mob', name, map, x, y, dir,   // cells; feet at (x, y); dir 0 S 1 W 2 N 3 E
  hp, sp, lv, stats: { str, agi, vit, int, dex, luk },
  effects: [{ id, until, power, from }], cast: null | { skill, lv, target, x, y, start, end },
  busyUntil, nextHit, cooldowns: { [skillId]: until }, target: null | actorId, path: [[x, y]], act: 'idle'|'walk'|'hit'|'cast'|'sit'|'sleep'|'dead'|... }
Player and Person also have: job, jobLv, exp, jobExp, statPoints, skillPoints, skills: { [skillId]: level }, equip: { [slot]: uid }, look, female
Person also: hidden (behind a door), place (PLACES id). Everything fixed about them is in PEOPLE[id].
Mob = Actor + { type: MONSTERS id, angry: false, homeX, homeY }
```
The player's id is `'player'`. Mob and drop ids are `'m12'`, `'d12'` from `S.nextId++`.

## Events, `emit(S, {...})`
`hit {at, n, crit, miss, el, from}`, `heal {at, n, sp}`, `die {at}`, `cast {who, skill, seconds}`, `skill {skill, from, at, x, y}`,
`level {who}`, `job {who}`, `effect {at, id}`, `drop {id}`, `pickup {item, n}`, `say {who, text}`, `emote {who, e}`,
`rel {who, friend, love}`, `note {text, tone: plain|good|bad|love}`.
Emotes: heart, broken, laugh, anger, sweat, music, question, exclaim, sleep, food, star, blush.

## Shared lists
- Elements: neutral water earth fire wind poison holy shadow ghost undead. Defence element has a level 1–4.
- Sizes: small medium large. Races: beast insect plant fish demon undead dragon spirit formless human.
- Effects: poison burn freeze stun sleep silence blind curse bleed slow provoke, and any buff id a skill defines.
- Equip slots: weapon shield armour cloak shoes head ring charm.
- Weapon kinds: fist dagger sword greatsword spear axe mace staff bow knuckle katar instrument book.

## A: content
```js
ITEMS[id] = { id, name, kind: 'use'|'food'|'gift'|'loot'|'gear'|'card'|'furniture'|'seed'|'fish'|'material'|'ammo', price, weight, text,
  look: { shape, colour, colour2 },            // see "Icon shapes"
  use: { hp, sp, cure: [effects], buff: { id, seconds, power }, warp: true, need: { hunger: 30 } },   // use and food
  slot, weapon, atk, matk, def, mdef, element, range, lv, jobs: [classId]|null, slots: 0–4,           // gear; weaponLv 1–4
  bonus: { str, agi, vit, int, dex, luk, hp, sp, hit, flee, crit, aspd, atkPct, matkPct, hpPct, spPct, speed,
           vsRace: { beast: 20 }, vsElement: {}, vsSize: {}, resist: { fire: 20 }, effectOnHit: { id, percent } },
  fits: slot,                                  // cards
  object: OBJECT type, tags: ['sweet','flower','book',...] }   // furniture; gifts
MONSTERS[id] = { id, name, mood: 'feral'|'calm', lv, hp, atk: [min, max], matk, def, mdef, stats, element, elementLv, size, race,
  range, speed (cells/s), attackDelay (s), exp, jobExp, sight (cells), boss, social (helps its own kind), skills: [{ id, lv, percent }],
  drops: [{ item, percent }], card, look: { body, colour, colour2, scale, extras }, text }
MAPS[id] = { id, name, w, h, indoor, lv: [low, high]|null, theme, ground: string[] (h rows of w tile letters), light,
  objects: [{ type, x, y, w, h, dir, ...}], portals: [{ x, y, w, h, to: { map, x, y } }], spawns: [{ monster, n }], home: true|undefined }
PLACES[id] = { map, x, y, dir, name, act, hidden }   // where people can be; hidden = behind a door
SHOPS[id] = { name, keeper: personId, sells: [itemId] }
QUESTS[id] = { id, name, giver: personId, lv, text, done, needs: [questId], goal: { kill|bring|befriend|reach: id, n }, reward: { exp, jobExp, coins, items: { id: n } } }
```
Tiles: `.` grass `,` tall grass `:` path `#` cobble `=` boards `s` sand `n` snow `i` ice `m` mud `c` cave floor `t` stone tile `r` rug
`~` water (blocks walking, not shots) `X` wall or cliff (blocks both) `T` tree (blocks both) `^` rock (blocks both) `f` flowers `b` bridge `o` farmland.
`isOpen(map, x, y)` and `isClear(map, x, y)` (shots) are exported from `maps.js` and count solid objects too.
Every open cell can be reached from every portal; a test proves it.

Maps: town `hollowmere` (64x56, square with fountain, market, park, pond, farm plots, 10 houses). Indoor: `home` (player's cottage, 16x12),
`tavern`, `chapel`, `guildhall`, `smithy`, `store`, `library`, `bathhouse`. Outside: `meadow` 1–9, `mine` 10–22 (dungeon), `woods` 8–20
(with the folk glade Fernhollow), `shore` 18–30 (with the merfolk cove), `desert` 28–42 (with an oasis camp), `crypt` 35–50 (dungeon),
`marsh` 42–56, `snowfield` 54–70 (with a hot spring lodge), `ruins` 68–84, `keep` 82–99 (dungeon, final boss). One boss per dungeon.
Outside maps are 70x70 to 90x90 and look hand-made: rivers, clearings, paths, landmarks.

PLACES ids that must exist: `house1`…`house10` (doors, hidden), `square-fountain`, `square-bench1`…`4`, `market-stall1`…`3`, `park-bench1`, `park-bench2`,
`pond`, `farm`, `graveyard`, `training-yard`, `town-gate`, `home-guest1`, `home-guest2`, `home-bed`, `tavern-bar`, `tavern-kitchen`, `tavern-table1`…`4`,
`tavern-stage`, `chapel-altar`, `chapel-pew1`, `chapel-pew2`, `chapel-infirmary`, `guild-desk`, `guild-board`, `guild-yard`, `smithy-forge`, `smithy-counter`,
`store-counter`, `library-desk`, `library-table1`, `library-table2`, `bath-pool1`, `bath-pool2`, `bath-desk`, `glade-tree`, `glade-hut1`, `glade-hut2` (hidden),
`glade-fire`, `cove-rocks`, `cove-pool`, `oasis-tent1`, `oasis-tent2` (hidden), `oasis-pool`, `oasis-stall`, `lodge-hearth`, `lodge-room1`, `lodge-room2` (hidden),
`lodge-spring`, `marsh-hut`, `marsh-hut-in` (hidden).

OBJECT types: bed stove table chair bench counter shelf bookcase desk bath toilet mirror wardrobe chest stage instrument easel fireplace fountain
well lamp sign stall tent hut house tree-big crop fishing-spot anvil cauldron altar pew grave statue dummy board fence barrel crate rug plant
brazier hot-spring portal-stone wreck. Each may have `solid` (default true for all but rug and crop) and `id`.

## B: classes and fighting
```js
CLASSES[id] = { id, name, tier: 0|1|2, from: classId|null, text, weapons: [kind], hp: [base, perLevel], sp: [base, perLevel],
  delay: { [weaponKind]: seconds }, jobBonus: { str: [job levels at which it rises], ... }, maxJob, look: { outfit, colour, colour2 } }
SKILLS[id] = { id, name, job, max: 1–10, type: 'passive'|'attack'|'magic'|'heal'|'buff'|'debuff'|'ground'|'toggle'|'summon', target: 'self'|'foe'|'friend'|'ground'|null,
  needs: { [skillId]: level }, row, col (place in the tree), range, area, element, sp: lv => n, cast: lv => s, delay: lv => s, cooldown: lv => s,
  weapons: [kind]|null, text: lv => 'what it does at this level', look: { shape, colour }, fx }
```
Tier 0 `novice`; tier 1 `swordsman mage archer acolyte thief merchant` (at novice job 10); tier 2 (at job 40): `knight crusader`, `wizard sage`,
`hunter bard`, `priest monk`, `assassin rogue`, `blacksmith alchemist`. 8–11 skills per tier 1 class, 10–14 per tier 2 class, with real trees.
```js
derive(S, actor) -> { maxHp, maxSp, atk: [min, max], matk: [min, max], hit, flee, dodge, crit, def, softDef, mdef, softMdef, delay (s per attack), range,
  speed, element, armour: { element, lv }, size, race, bonus, weapon, weight, maxWeight }       // for the player, people and mobs alike
attack(S, from, to)                      // one basic attack; the world decides when
canUse(S, actor, skillId, target) -> null | 'why not'
startSkill(S, actor, skillId, target)    // target: actorId, { x, y } or null; pays, casts, or acts at once
stepCombat(S, actor, dt)                 // casts that finish, effects, regeneration (slow; faster when sitting)
stepZones(S, dt)
hurt(S, to, amount, from, { el, crit }), restore(S, to, hp, sp), addEffect(S, to, id, seconds, power, from), hasEffect(actor, id)
blocked(actor) -> true while stunned, frozen or asleep
gainExp(S, actor, exp, jobExp), expFor(lv), jobExpFor(tier, jobLv), raiseStat(S, actor, stat), statCost(value), learnSkill(S, actor, skillId) -> null|'why not',
changeClass(S, actor, classId), nextClasses(actor), autoBuild(S, actor)   // spends a companion's points sensibly
useItem(S, itemId), equip(S, actor, uid), unequip(S, actor, slot), refine(S, uid) -> 'done'|'broken'|'why not', refineChance, setCard(S, uid, cardId)
```
`hurt` wakes sleepers, breaks casts, makes a calm mob `angry` (and its social kin near it), and at 0 hp sets `act: 'dead'` and emits `die`. The world hands out rewards.
`hurt` and hostile effects do nothing between two actors who aren't `hostile`. Formulas: Ragnarok before renewal. Base level 99, job 50.
Aim for a new player's first class after about 15 minutes and the second after about 4 hours of play.

## C: people and life
```js
PEOPLE[id] = { id, name, female, species, age (20+; long-lived ones say so), role, job (class), lv, stats, look, traits: [3–5], likes: [tags], loves: [itemId], hates: [tags],
  orientation note not needed: every woman may fall for the player, bio, home: placeId,
  schedule: [{ from: hour, place: placeId, act }], weekend: [...]|undefined, joins: true|false (can be a companion) }
TRAITS[id] = { id, name, text, opposite, ... }
newLife(S, { traits, wish }), newPeople(S), newSocial(S)       // called once for a new game
minuteLife(S), minuteSocial(S)                                 // the world calls each once per world minute
mood(S) -> { value: -100–100, name, moodlets: [{ id, name, value, until, text }] }, moodBonus(S) -> bonus object like an item's, used by derive
actionsFor(S, object) -> [{ id, name, ok, why }], startAct(S, actionId, object), stopAct(S)     // S.life.act = { id, object, until, ... } | null
feed(S, need, n), gainLife(S, lifeSkill, xp), wishes(S), promise(S, wishId), happen(S, kind, data)   // happen: the world reports kill, level, quest, map...
placeOf(S, personId) -> { place, act }                          // from the schedule, dates, moods, marriage
socialOptions(S, personId) -> [{ id, name, group: 'friendly'|'funny'|'romantic'|'mean'|'special', ok, why }]
interact(S, personId, id) -> { you, reply, accepted, friend, love }, gift(S, personId, itemId) -> same
relation(S, personId) -> { friend: -100–100, love: 0–100, stage, known: [traits found out], memories }
```
Needs, 0–100: hunger energy hygiene bladder social fun. Life skills 1–10: cooking fishing gardening charisma music smithing alchemy handiness.
Stages: stranger acquaintance friend goodfriend bestfriend | crush sweetheart fiancee wife | rival enemy ex.

## D: drawing
```js
createRenderer(canvas) -> { setMap(map, S), draw(S, dt, { hover, aim }), at(px, py) -> { x, y, id: actorId|dropId|null, object, portal }, screen(x, y) -> { x, y },
  zoomBy(factor), resize(), portrait(canvas, look), icon(canvas, look), stats() }
```
The camera follows the player. `draw` reads `S`, `MAPS`, `ITEMS`, `MONSTERS` and plays `S.fx`; it never changes `S`. Day and night come from the clock.
Person look: `{ skin, hair, hairStyle, eyes, outfit, colour, colour2, extras: [], height: 0.9–1.12 }`; colours are `'#rrggbb'`.
- hairStyle: short long ponytail bun braid twin-tails bob curly shaved wavy hime messy beard
- outfit: novice sword mage archer acolyte thief merchant knight crusader wizard sage hunter bard priest monk assassin rogue blacksmith alchemist
  apron dress gown robe tunic furs swim-wrap sailor nun scholar innkeeper smith farmer guard dancer
- extras: cat-ears fox-ears wolf-ears rabbit-ears elf-ears horns antlers halo feather-wings bat-wings dragon-wings fox-tail cat-tail wolf-tail fish-tail snake-tail
  dragon-tail leaves flower crown witch-hat glasses scarf hood circlet scales glow
- Mob body: blob mushroom rabbit bird bee beetle spider wolf boar cat bear snake frog crab fish bat plant tree skeleton ghost golem elemental dragon scorpion yeti eye armour worm
- Icon shapes: potion herb food bread meat fish fruit root tuber drink sword dagger greatsword spear axe mace staff bow knuckle katar instrument book shield armour robe cloak shoes hat helm
  ring charm card gem ore flower scroll key letter seed feather bone shell cloth wood coin gift bed table chair lamp plant rug stove bath star flame ice bolt leaf skull heart hand
  eye arrow cross sun moon wave wind fist boot wing shieldglow poison music

## E: screens and sound
`createUi(game)` in `js/ui.js`; `game` is made in `js/main.js` (read it) and is the only way the screens change anything, besides calling rule functions with `game.S`.
```js
createUi(game) -> {
  title(), play(),                 // show the title screen; show the game
  frame(events, dt),               // every frame: bars, clock, notes; reacts to 'meet' (opens the talk screen), 'object' (opens what can be done), 'note', 'level'...
  holds() -> bool,                 // true while a screen is open that stops the world (title, talk, shop, menu, making a character)
  toggle(panel), openSelf(), escape(), toast(text, tone),
  slot(i) -> { skill } | { item } | null,   // hotbar, 10 slots, kept in S.flags.hotbar
  hasActions(object) -> bool, placeFurniture(aim, x, y),
}
createSound() -> { unlock(), frame(S, events, dt), mute(on), setVolume(kind, 0–1) }   // everything synthesised with Web Audio; kinds: music, effects
```
Panels: character (stats, points, equipment, cards, class change), skills (tree), bag, life (needs, moodlets, wishes, life skills, career),
people (relationships), quests, map, party. Screens that hold the world: title, character creation, talk, shop, refining, cooking, menu.

## Decided while building

- **Start:** every stat begins at 3 with 24 points left, so a new player who spends nothing isn't helpless. He carries `START` (`world.js`): a knife, a shirt, tonics, food and one warp feather.
- **Gates:** he has to step off a gate before it works again (`p.onGate`), and paths treat gates as walls unless the goal is on one.
- **Camps:** inside a map's `safe` circles nothing hostile appears or attacks.
- **Spawns:** stronger and feral monsters appear farther from the map's first gate.
- **Places:** when several people have the same place, each stands on their own cell beside it (`spotAt`).
- **After a skill:** a fighter goes on with basic attacks; after a spell he stays where he is, unless he was already fighting that monster.
- **Saves:** `unpack` refuses a save that lacks any main part, and the damaged text is kept under `runehearth.save.damaged`.
