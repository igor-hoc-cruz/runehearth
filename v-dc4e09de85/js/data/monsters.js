/**
 * Every monster. Calm ones never start a fight; feral ones attack on sight. None of them is a person.
 * Numbers come from one curve per level (pre-renewal sizes), bent by a build and, where needed, by hand.
 * `card` names the monster's card; the world decides how often it falls, so it is not in `drops`.
 */

export const MONSTERS = {};

const CURVE = [ // level, health, attack, exp
  [1, 50, 9, 3], [5, 115, 20, 16], [10, 280, 34, 65], [20, 750, 34, 230], [30, 1100, 48, 560], [40, 1620, 78, 1100], [50, 2400, 138, 1900],
  [60, 3200, 195, 3400], [70, 4200, 255, 6000], [80, 5500, 375, 10500], [90, 7700, 410, 18000], [99, 9800, 500, 28000],
];
function atLevel(lv, column) {
  const next = Math.max(1, CURVE.findIndex(row => row[0] >= lv));
  const [low, high] = [CURVE[next - 1], CURVE[next]];
  return low[column] + (high[column] - low[column]) * (lv - low[0]) / (high[0] - low[0]);
}

const BUILDS = { // hp, atk and magic are shares of the curve; agi, vit, int, dex are shares of the level
  plain: { hp: 1, atk: 1, magic: 0.4, def: 1, mdef: 1, agi: 0.55, vit: 0.5, int: 0.3, dex: 1.1, speed: 2.6, delay: 1.7 },
  quick: { hp: 0.8, atk: 0.82, magic: 0.3, def: 0.6, mdef: 0.8, agi: 0.75, vit: 0.3, int: 0.3, dex: 1.2, speed: 3.8, delay: 1.2 },
  tough: { hp: 1.45, atk: 1.1, magic: 0.3, def: 1.6, mdef: 0.8, agi: 0.25, vit: 0.8, int: 0.2, dex: 1, speed: 1.8, delay: 2.1 },
  magic: { hp: 0.85, atk: 0.7, magic: 1.1, def: 0.6, mdef: 2, agi: 0.5, vit: 0.4, int: 0.8, dex: 1.1, speed: 2.3, delay: 1.8 },
};
const BOSS = { hp: 52, atk: 1.45, exp: 14 };

/** `more` overrides any field; `skills` are [id, level, percent] and `drops` is { item: percent }. */
function monster(id, name, mood, lv, build, [element, elementLv], size, race, [body, colour, colour2, scale = 1, extras = []], text, { skills = [], drops, ...more }) {
  const b = BUILDS[build], boss = !!more.boss, bossed = key => (boss ? BOSS[key] : 1);
  const gentle = Math.min(1, 0.6 + lv * 0.02); // beginners have no armour to speak of yet
  const atk = atLevel(lv, 2) * b.atk * bossed('atk') * gentle, exp = atLevel(lv, 3) * bossed('exp');
  const card = `${id}-card`;
  MONSTERS[id] = {
    id, name, mood, lv, hp: Math.round(atLevel(lv, 1) * b.hp * bossed('hp')),
    atk: [Math.max(1, Math.round(atk * 0.88)), Math.round(atk * 1.12) + 1], matk: Math.round(atLevel(lv, 2) * b.magic * bossed('atk')),
    def: Math.min(60, Math.round(lv * 0.3 * b.def)), mdef: Math.min(60, Math.round((lv * 0.2 + lv * lv * 0.0022) * b.mdef)),
    stats: { str: Math.round(lv * 0.7) + 1, agi: Math.round(lv * b.agi) + 1, vit: Math.round(lv * b.vit) + 1, int: Math.round(lv * b.int), dex: Math.round(lv * b.dex) + 5, luk: Math.round(lv * 0.3) + 1 },
    element, elementLv, size, race, range: 1.5, speed: b.speed, attackDelay: b.delay, exp: Math.round(exp), jobExp: Math.max(1, Math.round(exp * 0.65)),
    sight: boss ? 10 : 6, boss, social: false,
    skills: skills.map(([skill, level, percent]) => ({ id: skill, lv: level, percent })),
    drops: Object.entries(drops).map(([item, percent]) => ({ item, percent })),
    card, look: { body, colour, colour2, scale, extras }, text, ...more,
  };
}

/* ---------- The meadow, 1-9 ---------- */
monster('dewblob', 'Dewblob', 'calm', 1, 'plain', ['water', 1], 'small', 'plant', ['blob', '#8fd0e8', '#ffffff', 0.8], 'Morning dew that decided to stay. It bounces when it is happy, and it is always happy.',
  { speed: 1.6, drops: { 'dew-drop': 70, apple: 12, 'empty-bottle': 15, 'daisy-posy': 3, 'daisy-crown': 0.5 } });
monster('cloverhop', 'Cloverhop', 'calm', 2, 'quick', ['neutral', 1], 'small', 'beast', ['rabbit', '#f0e6d8', '#e8a8b0', 0.8], 'Steals carrots and looks you in the eye while doing it.',
  { hp: 60, drops: { 'soft-fur': 60, carrot: 12, 'carrot-seed': 8, 'clover-charm': 0.4, 'hop-ears': 0.3 } });
monster('leafnib', 'Leafnib', 'calm', 3, 'plain', ['earth', 1], 'small', 'insect', ['worm', '#8fc05a', '#e8d86a', 0.8], 'Eats one leaf a day, for about nineteen hours.',
  { speed: 1.4, drops: { 'leaf-scrap': 65, 'turnip-seed': 10, 'green-herb': 12, 'soft-fur': 8 } });
monster('puffcap', 'Puffcap', 'calm', 5, 'plain', ['earth', 1], 'small', 'plant', ['mushroom', '#d0483f', '#f7ecd8', 0.9], 'Sits very still and hopes to be mistaken for scenery.',
  { speed: 1.4, skills: [['mob-poison', 1, 5]], drops: { 'spore-cap': 60, 'forest-mushroom': 25, 'red-herb': 15, 'tonic-red': 4 } });
monster('buzzlet', 'Buzzlet', 'calm', 6, 'quick', ['wind', 1], 'small', 'insect', ['bee', '#f2c23c', '#3a2f2a', 0.7], 'Mild on its own. It is never on its own.',
  { social: true, drops: { honey: 30, 'leaf-scrap': 40, 'honey-candy': 4, 'paring-knife': 1 } });
monster('thistletusk', 'Thistletusk', 'feral', 8, 'tough', ['earth', 1], 'medium', 'beast', ['boar', '#7a5a44', '#9a6ab0', 1], 'A boar wearing half a hedge. It did not enjoy putting it on.',
  { hp: 270, speed: 2.8, sight: 5, skills: [['mob-roar', 1, 6]], drops: { bristle: 60, 'raw-meat': 35, 'boar-tusk-trophy': 1, 'padded-coat': 1, 'boar-pole': 1.5, 'iron-lump': 4 } });

/* ---------- The whispering woods, 8-20 ---------- */
monster('barkling', 'Barkling', 'calm', 10, 'tough', ['earth', 1], 'medium', 'plant', ['tree', '#7a5a3a', '#7fae52', 0.9], 'A sapling out for its first walk.',
  { drops: { 'bark-chip': 60, apple: 25, 'potato-seed': 8, 'kindling-hatchet': 1, 'apprentice-staff': 0.8 } });
monster('brasswing', 'Brasswing', 'calm', 12, 'tough', ['earth', 1], 'small', 'insect', ['beetle', '#b9872e', '#5a4a2a', 0.9], 'Polishes itself on tree trunks until noon.',
  { hp: 480, drops: { 'shiny-shell': 60, 'green-herb': 15, 'iron-lump': 10, 'round-shield': 0.8, 'ore-rough': 2 } });
monster('briarwolf', 'Briarwolf', 'feral', 14, 'quick', ['earth', 1], 'medium', 'beast', ['wolf', '#6a7a5a', '#3a4a34', 1], 'Thorns grow in its coat. The whole pack smells of roses and trouble.',
  { social: true, sight: 5, atk: [16, 22], skills: [['mob-bite', 1, 8]], drops: { 'wolf-fang': 50, 'raw-meat': 30, 'red-rose': 3, 'fox-dirk': 1, 'leather-vest': 0.8 } });
monster('hushowl', 'Hushowl', 'calm', 16, 'magic', ['wind', 1], 'small', 'beast', ['bird', '#a58a6a', '#f0e4cc', 1], 'It knows what you did last night. It thinks you did fine.',
  { speed: 3, skills: [['mob-stun', 1, 6]], drops: { 'owl-feather': 55, 'blue-herb': 8, 'tonic-azure': 4, 'feathered-cap': 0.5, 'old-tome': 0.6 } });
monster('silkstalker', 'Silkstalker', 'feral', 18, 'plain', ['poison', 1], 'medium', 'insect', ['spider', '#4a3f5a', '#c86aa0', 1.1], 'Knits all winter. Do not accept a scarf.',
  { skills: [['mob-poison', 2, 7]], drops: { 'spider-silk': 55, antidote: 12, 'wool-mantle': 0.8, 'venom-fang': 5, 'alley-katar': 0.8, 'ore-rough': 3 } });
monster('old-mossback', 'Old Mossback', 'feral', 20, 'tough', ['earth', 2], 'large', 'beast', ['bear', '#5a6a3a', '#8a6a4a', 1.8, ['leaves']], 'Slept through three kings. Someone woke it.',
  { boss: true, hp: 19500, atk: [36, 46], skills: [['mob-quake', 3, 12], ['mob-roar', 3, 10], ['mob-bite', 3, 10]], drops: { 'trophy-moss': 100, 'bear-gloves': 20, 'ore-rough': 80, honey: 100, 'field-cleaver': 12, 'ring-of-heart': 8 } });

/* ---------- The old mine, 10-22 ---------- */
monster('soot-bat', 'Soot Bat', 'feral', 11, 'quick', ['shadow', 1], 'small', 'beast', ['bat', '#4a4048', '#c86a4a', 0.8], 'Hangs in the dark like laundry, then does not.',
  { social: true, drops: { 'bat-wing': 60, coal: 20, 'eye-drops': 6, 'arrow-dusk': 5 } });
monster('pebblet', 'Pebblet', 'calm', 13, 'tough', ['earth', 2], 'small', 'formless', ['golem', '#8f8a80', '#d8b86a', 0.7], 'A small rock with a big sense of duty.',
  { drops: { 'pebble-heart': 60, 'iron-lump': 25, 'ore-rough': 4, 'stone-shard': 2, salt: 15 } });
monster('glowgrub', 'Glowgrub', 'calm', 15, 'plain', ['fire', 1], 'small', 'insect', ['worm', '#f0b84a', '#7a4a2a', 1], 'Miners used to read by them. The grubs had notes about the plot.',
  { speed: 1.4, skills: [['mob-fire', 1, 6]], drops: { 'wisp-wax': 8, coal: 40, 'leaf-scrap': 30, 'ember-shard': 2, 'lamp-brass': 1 } });
monster('rustjaw', 'Rustjaw', 'feral', 18, 'tough', ['earth', 1], 'medium', 'insect', ['beetle', '#a85a34', '#5a5a62', 1.2], 'Eats pickaxes. Prefers them with someone attached.',
  { skills: [['mob-bite', 2, 10]], drops: { 'shiny-shell': 45, 'iron-lump': 40, 'ore-rough': 6, 'miner-crescent': 0.7, 'brass-knuckles': 1 } });
monster('pickbone', 'Pickbone', 'feral', 20, 'plain', ['undead', 1], 'medium', 'undead', ['skeleton', '#dcd2b8', '#8a5a34', 1], 'Still on shift. Nobody told the bones.',
  { skills: [['mob-stun', 1, 8]], drops: { 'old-bone': 55, coal: 30, 'ore-rough': 7, 'logger-axe': 1, 'iron-helm': 0.5, 'odd-skull': 2 } });
monster('gravelmaw', 'Gravelmaw', 'feral', 22, 'tough', ['earth', 2], 'large', 'formless', ['golem', '#7a5a44', '#ff9a4a', 1.9, ['glow']], 'The mine dug too deep, and the deep dug back.',
  { boss: true, hp: 20000, skills: [['mob-quake', 4, 15], ['mob-bolt', 2, 8]], drops: { 'trophy-gravel': 100, 'ore-rough': 100, 'ore-fine': 20, 'bell-hammer': 15, 'chainmail': 15, 'ring-of-might': 10 } });

/* ---------- The shore, 18-30 ---------- */
monster('tidepincer', 'Tidepincer', 'calm', 19, 'tough', ['water', 1], 'small', 'fish', ['crab', '#e0653f', '#f8d8b0', 0.9], 'Walks sideways so you never know if it is leaving.',
  { drops: { 'crab-claw': 55, 'crab-meat': 25, salt: 25, 'sea-glass': 6, 'tide-pearl': 0.5 } });
monster('brinegull', 'Brinegull', 'feral', 21, 'quick', ['wind', 1], 'small', 'beast', ['bird', '#eef2f4', '#e8a03a', 0.9], 'It has seen your lunch, and it has plans.',
  { drops: { 'owl-feather': 40, 'hawk-feather': 3, 'fish-mackerel': 12, 'arrow-gale': 15, 'gale-shard': 2, 'horn-bow': 0.7 } });
monster('skipfin', 'Skipfin', 'calm', 22, 'quick', ['water', 1], 'small', 'fish', ['fish', '#6fb8c8', '#f2d0a0', 0.9], 'Learned to walk last summer and will not stop showing people.',
  { drops: { 'sea-scale': 55, 'fish-snapper': 6, 'frost-shard': 2, 'river-blade': 0.7, 'sea-glass': 8 } });
monster('jellybell', 'Jellybell', 'calm', 25, 'magic', ['water', 2], 'medium', 'fish', ['blob', '#b3a6ec', '#f0eaff', 1.1, ['glow']], 'Drifts inland on foggy mornings, ringing softly.',
  { social: true, skills: [['mob-ice', 2, 10]], drops: { 'jelly-bell': 55, 'blue-herb': 15, 'tonic-azure': 6, 'music-box': 0.8, 'frostknot-staff': 0.7 } });
monster('kelp-viper', 'Kelp Viper', 'feral', 28, 'plain', ['water', 2], 'medium', 'fish', ['snake', '#3f7a5a', '#d8c85a', 1.2], 'Looks exactly like seaweed until the last second.',
  { skills: [['mob-poison', 3, 12], ['mob-bite', 2, 8]], drops: { 'venom-fang': 50, 'sea-scale': 35, antidote: 10, 'reef-trident': 0.8, 'pearl-earrings': 1, 'ore-rough': 6 } });

/* ---------- The desert, 28-42 ---------- */
monster('cactling', 'Cactling', 'calm', 30, 'tough', ['earth', 1], 'medium', 'plant', ['plant', '#6f9a4c', '#e86a9a', 1], 'Wants a hug. Understands why not.',
  { drops: { 'cactus-spine': 55, 'oasis-date': 20, 'tonic-amber': 6, 'daisy-crown': 1, 'red-herb': 30 } });
monster('glasstail', 'Glasstail', 'feral', 33, 'plain', ['fire', 1], 'small', 'insect', ['scorpion', '#e07a3a', '#5a2f2a', 1], 'Its sting is glass, its temper is not transparent.',
  { skills: [['mob-poison', 3, 6], ['mob-fire', 2, 5]], drops: { 'scorpion-tail': 50, 'ember-shard': 3, 'arrow-fire': 20, 'stinger-katar': 0.6, 'ore-rough': 7 } });
monster('dustjackal', 'Dustjackal', 'feral', 36, 'quick', ['earth', 1], 'medium', 'beast', ['wolf', '#c89a5a', '#6a4a34', 1.05], 'They laugh before they bite. The joke is you.',
  { social: true, sight: 5, atk: [36, 46], skills: [['mob-bite', 3, 8]], drops: { 'wolf-fang': 55, 'raw-meat': 35, 'fang-necklace': 0.8, 'steel-longblade': 0.7, 'swift-shoes': 0.7 } });
monster('sunscale', 'Sunscale', 'calm', 38, 'magic', ['fire', 2], 'medium', 'dragon', ['dragon', '#f0b13a', '#fff0a8', 0.9], 'A very small dragon with a very large nap schedule.',
  { skills: [['mob-fire', 3, 14]], drops: { 'sun-scale': 50, 'ember-shard': 5, spice: 20, 'cinder-mantle': 0.4, 'ruby-brooch': 1 } });
monster('burrowmaw', 'Burrowmaw', 'feral', 41, 'tough', ['earth', 2], 'large', 'insect', ['worm', '#a8784a', '#e8b0a0', 1.7], 'The dune moved. Dunes do not usually chew.',
  { sight: 5, skills: [['mob-quake', 3, 10]], drops: { 'cactus-spine': 30, 'sun-scale': 25, 'stone-shard': 6, 'ore-fine': 1.5, gravedigger: 0.8, 'red-harvest': 0.5 } });

/* ---------- The crypt, 35-50 ---------- */
monster('rattlebones', 'Rattlebones', 'feral', 37, 'plain', ['undead', 1], 'medium', 'undead', ['skeleton', '#e8dcc0', '#5a6a8a', 1.1], 'Marches the same corridor every night and has worn a groove.',
  { skills: [['mob-curse', 1, 6]], drops: { 'old-bone': 60, 'grave-dust': 30, 'tower-shield': 0.7, 'tusk-lance': 0.5, 'holy-water': 8 } });
monster('candle-wisp', 'Candle Wisp', 'calm', 40, 'magic', ['ghost', 1], 'small', 'formless', ['ghost', '#a8e4e0', '#ffffff', 0.8, ['glow']], 'Keeps the graves lit. Someone ought to.',
  { skills: [['mob-bolt', 2, 10]], drops: { 'wisp-wax': 55, 'star-dust': 5, 'blue-herb': 18, 'owl-staff': 0.6, 'lamp-paper': 2 } });
monster('tomb-eye', 'Tomb Eye', 'feral', 43, 'magic', ['shadow', 2], 'medium', 'demon', ['eye', '#b8b0d8', '#8a2f4a', 1], 'Never blinks. Has never needed to.',
  { range: 5, skills: [['mob-curse', 2, 10], ['mob-bolt', 3, 12]], drops: { 'dull-eye': 50, 'eye-drops': 15, 'star-dust': 6, 'crescent-knife': 0.6, 'star-map': 3 } });
monster('hollowplate', 'Hollowplate', 'feral', 46, 'tough', ['undead', 1], 'medium', 'formless', ['armour', '#7f8894', '#c8a45a', 1.15], 'A suit of armour still guarding a man who left.',
  { skills: [['mob-stun', 2, 10]], drops: { 'plate-scrap': 50, 'iron-lump': 40, 'ore-fine': 2, 'plate-armour': 0.6, 'ember-tongue': 0.5, 'iron-greaves': 0.6 } });
monster('knellmourn', 'Knellmourn', 'feral', 50, 'magic', ['undead', 1], 'large', 'undead', ['ghost', '#5a5a8a', '#d8d4f0', 2, ['glow']], 'The great bell drowned with the old church. Its last note is still looking for the way out.',
  { boss: true, hp: 165000, range: 5, skills: [['mob-bolt', 6, 14], ['mob-curse', 4, 12], ['mob-stun', 4, 8]], drops: { 'trophy-knell': 100, 'ore-fine': 100, 'bell-charm': 25, 'oathbound': 6, 'moonsilk-robe': 20, 'comet-rod': 8, 'star-dust': 100 } });

/* ---------- The marsh, 42-56 ---------- */
monster('bogbelcher', 'Bogbelcher', 'calm', 44, 'tough', ['poison', 1], 'medium', 'fish', ['frog', '#7d9a3e', '#e8d86a', 1.2], 'Sings bass in the evening choir. The choir is all bass.',
  { skills: [['mob-poison', 3, 8]], drops: { 'bog-gland': 55, 'fish-mudcat': 8, 'panacea': 3, 'reed-harp': 0.7 } });
monster('gloomcap', 'Gloomcap', 'calm', 47, 'magic', ['poison', 2], 'small', 'plant', ['mushroom', '#6a4f8a', '#cfb8ea', 1.1, ['glow']], 'Grows where someone once sat and sighed.',
  { speed: 1.5, skills: [['mob-curse', 2, 8]], drops: { 'gloom-spore': 55, 'forest-mushroom': 30, 'tonic-indigo': 3, 'dew-circlet': 0.5, 'morning-thistle': 0.6 } });
monster('mirejaw', 'Mirejaw', 'feral', 49, 'plain', ['poison', 2], 'large', 'beast', ['snake', '#5a6a3a', '#c8b84a', 1.5], 'All throat, with a little snake at each end.',
  { skills: [['mob-poison', 5, 14], ['mob-bite', 4, 10]], drops: { 'venom-fang': 60, 'bog-gland': 30, 'arrow-venom': 25, 'viper-bow': 0.5, 'shadow-leathers': 0.6 } });
monster('snarevine', 'Snarevine', 'feral', 52, 'plain', ['earth', 2], 'medium', 'plant', ['plant', '#4a7a3a', '#c83a6a', 1.3], 'Polite people say it is reaching for the light.',
  { range: 3, speed: 1.2, skills: [['mob-stun', 3, 10]], drops: { 'drowned-root': 45, 'green-herb': 40, 'weaver-needle': 0.4, 'tomato-seed': 10, 'stone-shard': 7, 'thunder-palms': 0.5 } });
monster('drownwood', 'Drownwood', 'feral', 55, 'tough', ['undead', 1], 'large', 'plant', ['tree', '#4f4a3a', '#8fa07a', 1.6], 'It fell in the flood and got up again, wrong.',
  { skills: [['mob-quake', 4, 10], ['mob-heal', 3, 5]], drops: { 'drowned-root': 60, 'gloom-spore': 25, 'ore-fine': 3, stormsplitter: 0.5, 'stormbound-codex': 0.5, 'horned-helm': 0.5 } });

/* ---------- The snowfield, 54-70 ---------- */
monster('mantlehare', 'Mantlehare', 'calm', 56, 'quick', ['water', 1], 'small', 'beast', ['rabbit', '#f4f8fc', '#8fb0d0', 1], 'Wears its own scarf. Did not ask your opinion of it.',
  { drops: { 'winter-pelt': 40, 'soft-fur': 60, snowberry: 25, 'snow-boots': 0.6, 'wool-scarf': 4 } });
monster('rimefang', 'Rimefang', 'feral', 60, 'quick', ['water', 2], 'medium', 'beast', ['wolf', '#d8e8f4', '#5f86b0', 1.2], 'The howl reaches you first, then the cold, then the rest.',
  { social: true, sight: 8, skills: [['mob-bite', 5, 12], ['mob-ice', 3, 8]], drops: { 'frost-fang': 50, 'winter-pelt': 30, 'frost-shard': 8, 'lodge-furs': 0.6, 'mantis-katar': 0.4 } });
monster('shagback', 'Shagback', 'calm', 63, 'tough', ['water', 2], 'large', 'beast', ['yeti', '#eef4fa', '#7a94b0', 1.5], 'Shy, enormous, and very sorry about your fence.',
  { skills: [['mob-quake', 5, 8]], drops: { 'winter-pelt': 65, 'raw-meat': 40, 'avalanche-axe': 0.5, 'vesper-star': 0.4, 'frost-sorbet': 3 } });
monster('shardling', 'Shardling', 'feral', 67, 'magic', ['water', 3], 'small', 'formless', ['elemental', '#9fd4f2', '#ffffff', 1], 'A snowflake that took things personally.',
  { range: 6, skills: [['mob-ice', 6, 18], ['mob-bolt', 4, 6]], drops: { 'frost-shard': 40, 'frost-fang': 30, 'star-dust': 12, 'glacier-pike': 0.5, 'moonstone-ring': 0.3, 'mirror-shield': 0.5 } });
monster('rimewing', 'Rimewing', 'feral', 70, 'plain', ['water', 2], 'large', 'dragon', ['dragon', '#9fd8f8', '#f2fbff', 2.2, ['dragon-wings']], 'Winter is only the shadow it casts on the way south.',
  { boss: true, sight: 11, skills: [['mob-ice', 10, 16], ['mob-roar', 6, 8], ['mob-quake', 6, 8]], drops: { 'trophy-rime': 100, 'ore-fine': 100, 'drakehide-coat': 25, 'giant-toothpick': 8, 'moon-silver': 60, 'cloudstep-boots': 10, 'sunstone-ring': 10 } });

/* ---------- The ruins, 68-84 ---------- */
monster('sentry-stone', 'Sentry Stone', 'calm', 71, 'tough', ['earth', 2], 'large', 'formless', ['golem', '#a8a08a', '#7fd6c8', 1.5], 'Told to stay, so it stays. The city it guards did not.',
  { skills: [['mob-quake', 6, 10]], drops: { 'sentry-rune': 50, 'stone-shard': 25, 'ore-fine': 4, 'mountain-knock': 0.4, 'quiet-fists': 0.4 } });
monster('glyph-hawk', 'Glyph Hawk', 'feral', 75, 'quick', ['neutral', 2], 'medium', 'beast', ['bird', '#f6e6a8', '#c8703a', 1.3, ['glow']], 'Someone wrote a warning in the sky. It learned to dive.',
  { skills: [['mob-bolt', 6, 12]], drops: { 'glyph-feather': 50, 'arrow-silver': 30, 'owl-mask': 0.6, skyhook: 0.3, 'unwritten-book': 0.4 } });
monster('storm-core', 'Storm Core', 'calm', 78, 'magic', ['wind', 3], 'medium', 'formless', ['elemental', '#f0e04c', '#6fc3e8', 1.2, ['glow']], 'Weather with nowhere to be.',
  { range: 5, skills: [['mob-bolt', 8, 18], ['mob-stun', 5, 8]], drops: { 'gale-shard': 45, 'star-dust': 20, 'spark-charm': 0.5, heartstring: 0.4, 'tonic-indigo': 8 } });
monster('ivory-prowler', 'Ivory Prowler', 'feral', 82, 'quick', ['wind', 1], 'medium', 'beast', ['cat', '#fbf4e2', '#d8b46a', 1.4], 'The old kings kept cats. The cats kept the city.',
  { sight: 4, hp: 5400, atk: [310, 395], sight: 8, skills: [['mob-bite', 8, 14]], drops: { 'ivory-claw': 50, 'moon-silver': 6, 'eclipse-katar': 0.3, 'windshadow-garb': 0.3, 'last-whisper': 0.3 } });

/* ---------- The keep, 82-99 ---------- */
monster('emberling', 'Emberling', 'calm', 83, 'magic', ['fire', 3], 'small', 'formless', ['elemental', '#f0702c', '#ffe08a', 0.9, ['glow']], 'The last sparks of the keep\'s own hearth. They are frightened too.',
  { skills: [['mob-fire', 8, 16]], drops: { 'ember-ash': 55, 'ember-shard': 40, 'first-ember': 0.3, 'starweave-robe': 0.3, 'tonic-white': 15 } });
monster('ashplate', 'Ashplate', 'feral', 86, 'tough', ['fire', 2], 'large', 'demon', ['armour', '#4a3a3a', '#ff8a3a', 1.4, ['glow']], 'Armour with a furnace where the oath used to be.',
  { skills: [['mob-fire', 8, 12], ['mob-stun', 6, 8]], drops: { 'ember-ash': 50, 'plate-scrap': 60, 'ore-fine': 6, 'furnace-heart': 0.4, 'runed-plate': 0.3, dawnwall: 0.3 } });
monster('nightscale', 'Nightscale', 'feral', 90, 'plain', ['shadow', 2], 'large', 'dragon', ['dragon', '#3a2f55', '#8f6fd8', 1.6], 'You notice it when the torches on one side go out.',
  { skills: [['mob-curse', 8, 12], ['mob-bite', 9, 10]], drops: { 'night-scale': 50, 'arrow-dusk': 40, 'dawnspire': 0.3, 'nightfall-cape': 0.4, 'hearthlight': 0.25, 'moon-silver': 8 } });
monster('gravewing', 'Gravewing', 'feral', 94, 'quick', ['shadow', 1], 'medium', 'demon', ['bat', '#5a3a4a', '#e0528a', 1.6], 'Every one of them is late for the same funeral.',
  { social: true, sight: 8, skills: [['mob-bite', 10, 12], ['mob-curse', 7, 8]], drops: { 'night-scale': 35, 'bat-wing': 60, 'world-hinge': 0.25, 'ember-crown': 0.2, 'tonic-dawn': 3 } });
monster('vhorrak', 'Vhorrak, the Hungry Dark', 'feral', 99, 'magic', ['shadow', 2], 'large', 'demon', ['dragon', '#2a1f3d', '#e0528a', 2.6, ['horns', 'glow']], 'It has eaten six hearths. It can smell the seventh.',
  { boss: true, hp: 640000, speed: 3, range: 3, sight: 12, skills: [['mob-curse', 10, 12], ['mob-quake', 10, 12], ['mob-bolt', 10, 14], ['mob-heal', 6, 1], ['mob-roar', 8, 6]],
    drops: { 'trophy-dark': 100, 'hearth-pendant': 100, 'ore-fine': 100, 'moon-silver': 100, 'ember-crown': 15, 'world-hinge': 15, 'hearthlight': 15, 'first-ember': 15, 'tonic-dawn': 100 } });
