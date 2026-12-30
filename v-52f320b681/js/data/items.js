/**
 * Everything that fits in a bag, and who sells it.
 * `price` is what a shop asks; weights are in the same unit as a derived maxWeight (a tonic is 7, a sword about 50).
 * Fields beyond the contract: `recipe` + `craft` + `skill` (what makes it, and the life skill level it takes),
 * `grows` + `hours` (seeds), `where` + `skill` (fish), `w`, `h`, `quality` 1-3 (furniture).
 */

export const ITEMS = {};

function add(kind, id, name, price, weight, shape, colour, colour2, text, extra = {}) {
  ITEMS[id] = { id, name, kind, price, weight, text, look: { shape, colour, colour2 }, ...extra };
}

/* ---------- Tonics, cures and other things to use ---------- */

add('use', 'tonic-red', 'Red Tonic', 40, 7, 'potion', '#d8433b', '#f6d7c8', 'Tastes of rust and raspberries.', { use: { hp: 45 }, recipe: { 'red-herb': 2, 'empty-bottle': 1 }, craft: 'alchemy', skill: 1 });
add('use', 'tonic-amber', 'Amber Tonic', 150, 9, 'potion', '#e8963a', '#fbe6c0', 'Warm all the way down to the knees.', { use: { hp: 105 }, recipe: { 'red-herb': 3, honey: 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 3 });
add('use', 'tonic-gold', 'Golden Tonic', 360, 12, 'potion', '#f2c53d', '#fff6d0', 'Every soldier keeps one for the day they hope never comes.', { use: { hp: 175 }, recipe: { 'red-herb': 4, 'green-herb': 2, 'empty-bottle': 1 }, craft: 'alchemy', skill: 5 });
add('use', 'tonic-white', 'White Tonic', 800, 14, 'potion', '#f4f1ea', '#b8c8d8', 'So pure it has no taste, which is somehow worse.', { use: { hp: 340 }, recipe: { 'red-herb': 5, 'star-dust': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 7 });
add('use', 'tonic-azure', 'Azure Drops', 420, 6, 'potion', '#4f8fe0', '#d6e8ff', 'A sip clears the head. Two sips and you count in rhyme.', { use: { sp: 25 }, recipe: { 'blue-herb': 2, 'empty-bottle': 1 }, craft: 'alchemy', skill: 3 });
add('use', 'tonic-indigo', 'Indigo Draught', 1500, 12, 'potion', '#4a3fb5', '#cfc8ff', 'Bottled at midnight, or the cork turns blue in protest.', { use: { sp: 70 }, recipe: { 'blue-herb': 4, 'star-dust': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 6 });
add('use', 'tonic-dawn', 'Dawn Elixir', 6000, 20, 'potion', '#ffcf8a', '#ff8fa0', 'Someone stayed up all night to catch this.', { use: { hp: 900, sp: 150 }, recipe: { 'tonic-white': 1, 'tonic-indigo': 1, 'star-dust': 3 }, craft: 'alchemy', skill: 9 });
add('use', 'antidote', 'Antidote', 60, 5, 'potion', '#5fae4b', '#e2f2c4', 'Bitter enough to scare the poison out.', { use: { cure: ['poison'] }, recipe: { 'green-herb': 2, 'empty-bottle': 1 }, craft: 'alchemy', skill: 1 });
add('use', 'eye-drops', 'Eye Drops', 60, 4, 'potion', '#8fd3e8', '#ffffff', 'Blink. Blink again. There you are.', { use: { cure: ['blind'] } });
add('use', 'throat-syrup', 'Throat Syrup', 70, 4, 'potion', '#c9822b', '#f7dfa6', 'For singers, scolders and silenced mages.', { use: { cure: ['silence'] } });
add('use', 'bandage', 'Linen Bandage', 35, 3, 'cloth', '#efe6d2', '#c95b4a', 'Boiled, folded and only slightly itchy.', { use: { hp: 15, cure: ['bleed'] } });
add('use', 'holy-water', 'Blessed Water', 120, 6, 'potion', '#dff3ff', '#f3d776', 'Elsbeth blesses a whole barrel every Sunday.', { use: { cure: ['curse'] } });
add('use', 'panacea', 'Panacea', 650, 8, 'potion', '#7fd18b', '#fff0a8', 'One leaf, one prayer, no more trouble.', { use: { cure: ['poison', 'burn', 'silence', 'blind', 'curse', 'bleed', 'slow'] }, recipe: { 'green-herb': 4, 'holy-water': 1, 'star-dust': 1 }, craft: 'alchemy', skill: 5 });
add('use', 'draught-haste', 'Quickstep Draught', 900, 8, 'potion', '#f2e04c', '#6fc3e8', 'Your hands arrive before you do.', { use: { buff: { id: 'haste', seconds: 300, power: 12 } }, recipe: { 'gale-shard': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 4 });
add('use', 'draught-might', 'Bull Draught', 900, 8, 'potion', '#b8402c', '#f2a65a', 'Osric swears no relatives were involved.', { use: { buff: { id: 'might', seconds: 300, power: 10 } }, recipe: { 'ember-shard': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 4 });
add('use', 'draught-clarity', 'Clear Mind Draught', 900, 8, 'potion', '#8f7be0', '#e6f0ff', 'Suddenly you remember where you left everything.', { use: { buff: { id: 'clarity', seconds: 300, power: 10 } }, recipe: { 'frost-shard': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 4 });
add('use', 'draught-stone', 'Stoneskin Draught', 900, 10, 'potion', '#8c8577', '#d8cfae', 'Chew before swallowing.', { use: { buff: { id: 'stoneskin', seconds: 300, power: 10 } }, recipe: { 'stone-shard': 1, 'empty-bottle': 1 }, craft: 'alchemy', skill: 4 });
add('use', 'warp-feather', 'Homing Feather', 300, 2, 'feather', '#7fc8e8', '#ffffff', 'Let go of it and it falls toward Hollowmere, and so do you.', { use: { warp: true } });

/** What a buff from a bottle or a meal does, as a bonus like an item's. The number is the buff's `power`. */
export const ITEM_BUFFS = {
  haste: power => ({ aspd: power }),
  might: power => ({ atkPct: power }),
  clarity: power => ({ matkPct: power }),
  stoneskin: power => ({ softDef: power }),
};

/* ---------- Ingredients ---------- */

const ingredient = (id, name, price, shape, colour, colour2, text, extra = {}) =>
  add('material', id, name, price, 2, shape, colour, colour2, text, { tags: ['ingredient'], ...extra });
ingredient('flour', 'Mill Flour', 16, 'cloth', '#f3ead6', '#d8c39a', 'The start of nearly everything good.');
ingredient('salt', 'Sea Salt', 14, 'gem', '#ffffff', '#cfdde6', 'Scraped off the rocks by patient people.');
ingredient('spice', 'Caravan Spice', 60, 'herb', '#d1662a', '#f0b545', 'A pinch wakes the stew. Two pinches wake the street.');
ingredient('egg', 'Speckled Egg', 14, 'fruit', '#f2e3c6', '#b98d5a', 'Handle it like a secret.');
ingredient('milk', 'Fresh Milk', 18, 'drink', '#fdfdf8', '#b9d3e6', 'From a cow with strong opinions.');
ingredient('raw-meat', 'Wild Meat', 24, 'meat', '#c65a4e', '#f2d0bd', 'Better on a pan than on the hoof.');
ingredient('crab-meat', 'Crab Meat', 60, 'meat', '#f08a62', '#fff0e2', 'Sweet, white and hard won.');
ingredient('honey', 'Meadow Honey', 40, 'potion', '#f0b02e', '#fff0a0', 'The bees would like a word about this.', { kind: 'food', use: { hp: 30, sp: 5, need: { hunger: 6 } }, tags: ['ingredient', 'sweet'] });
ingredient('forest-mushroom', 'Forest Mushroom', 20, 'food', '#b9835a', '#f4e6cf', 'The safe kind. Probably. Yes, the safe kind.');
ingredient('oasis-date', 'Oasis Date', 40, 'fruit', '#7a4326', '#c98a4e', 'Dried by the sun, sticky as gossip.', { kind: 'food', use: { hp: 25, need: { hunger: 8 } }, tags: ['ingredient', 'sweet', 'fruit'] });
ingredient('snowberry', 'Snowberry', 70, 'fruit', '#dbe8ff', '#7f9be0', 'Cold on the tongue, warm in the belly.', { kind: 'food', use: { sp: 8, need: { hunger: 6 } }, tags: ['ingredient', 'sweet', 'fruit'] });

/* ---------- Seeds and what they grow into ---------- */

function crop(id, name, seedPrice, price, hours, shape, colour, colour2, text, extra = {}) {
  const edible = extra.kind ? {} : { use: { hp: 12, need: { hunger: 8 } } };
  add('food', id, name, price, 3, shape, colour, colour2, text, { ...edible, tags: ['ingredient', 'vegetable'], ...extra });
  add('seed', `${id}-seed`, `${name} Seeds`, seedPrice, 1, 'seed', colour, '#a57c4b', `Give them earth, water and about ${hours} hours.`, { grows: id, hours });
}
crop('turnip', 'Turnip', 10, 34, 24, 'root', '#e9d7ee', '#7fae52', 'Humble, round and never late.');
crop('carrot', 'Carrot', 14, 48, 30, 'root', '#ee8433', '#6da544', 'Cloverhops have been known to start wars for one.');
crop('potato', 'Potato', 18, 62, 36, 'tuber', '#c69a5c', '#8a6538', 'It believes in itself, and so should you.');
crop('tomato', 'Tomato', 26, 90, 44, 'fruit', '#da3d33', '#5d9c3f', 'A fruit, says Odette. Nobody asked, says Osric.');
crop('strawberry', 'Strawberry', 40, 140, 52, 'fruit', '#e2374f', '#6fae4a', 'The first one never reaches the basket.', { tags: ['ingredient', 'sweet', 'fruit'] });
crop('pumpkin', 'Pumpkin', 60, 230, 72, 'fruit', '#e67f25', '#5e8a3a', 'Half dinner, half furniture.');
crop('moonbell', 'Moonbell', 90, 320, 60, 'flower', '#c3b8f5', '#6d63b8', 'It opens after dark and hums if you lean close.', { kind: 'gift', tags: ['flower', 'night', 'romantic'] });
crop('red-herb', 'Red Herb', 12, 26, 20, 'herb', '#d24a3d', '#7a9a45', 'Chew it for a scratch, brew it for a gash.', { kind: 'material', tags: ['herb'] });

/* ---------- Fish: `where` lists the maps, `skill` the fishing level it takes ---------- */

const fish = (id, name, price, skill, where, colour, colour2, text) =>
  add('fish', id, name, price, 5, 'fish', colour, colour2, text, { skill, where, tags: ['fish', 'ingredient'] });
fish('fish-minnow', 'Silver Minnow', 16, 1, ['hollowmere', 'meadow', 'woods'], '#c9d4dc', '#7f93a3', 'Barely a fish. More of a suggestion.');
fish('fish-perch', 'Pond Perch', 34, 1, ['hollowmere', 'meadow'], '#8fae5a', '#d9a441', 'Lives under the town bridge and knows everything.');
fish('fish-carp', 'Old Carp', 60, 2, ['hollowmere', 'meadow', 'woods'], '#c98a3c', '#f0d9a2', 'Bram has named this one four times.');
fish('fish-trout', 'Fern Trout', 90, 3, ['woods'], '#7fa388', '#d87f6a', 'Freckled, quick and vain.');
fish('fish-mackerel', 'Striped Mackerel', 100, 3, ['shore'], '#4f7fa6', '#dfe8ee', 'Travels in crowds and never says sorry.');
fish('fish-snapper', 'Rose Snapper', 170, 4, ['shore'], '#e07a7a', '#ffd9cf', 'Blushes when caught.');
fish('fish-puffer', 'Grumpy Puffer', 210, 5, ['shore'], '#d9c35a', '#fdf6d2', 'Its whole argument is getting bigger.');
fish('fish-sandeel', 'Glass Sandeel', 260, 5, ['desert'], '#e6d3a0', '#a9d6cf', 'Lives in the one pool for a hundred miles.');
fish('fish-mudcat', 'Mudwhisker', 300, 6, ['marsh'], '#6d5a45', '#b9a27c', 'The whiskers are honest. The smile is not.');
fish('fish-lanternjaw', 'Lanternjaw', 420, 7, ['marsh', 'mine'], '#3a3f5c', '#ffd35a', 'It brought its own light to be found by.');
fish('fish-frostchar', 'Frost Char', 460, 7, ['snowfield'], '#a9cdea', '#f08c6c', 'Pulled through the ice, and very surprised.');
fish('fish-moonkoi', 'Moon Koi', 800, 8, ['hollowmere', 'ruins'], '#f5f0e6', '#e0603f', 'Rises only when nobody is talking.');
fish('fish-crownpike', 'Crown Pike', 1200, 9, ['ruins', 'snowfield'], '#8aa0a8', '#f0c84a', 'Wears a ridge of gold and expects a bow.');
fish('fish-tidelord', 'The Tidelord', 3000, 10, ['shore'], '#23507a', '#f2d26b', 'Sailors toast it. It has never once toasted back.');

/* ---------- Meals and drinks ---------- */

const dish = (id, name, price, hunger, shape, colour, colour2, text, use = {}, recipe, skill, tags = []) =>
  add('food', id, name, price, 6, shape, colour, colour2, text,
    { use: { ...use, need: { hunger, ...use.need } }, tags: ['meal', ...tags], ...(recipe && { recipe, craft: 'cooking', skill }) });
dish('apple', 'Crisp Apple', 15, 10, 'fruit', '#d63c35', '#6ba34a', 'Polished on a sleeve, as is proper.', { hp: 12 }, undefined, 0, ['sweet', 'fruit']);
dish('bread', 'Hearth Bread', 30, 28, 'bread', '#d9a05b', '#f4dcae', 'Best in the first ten minutes of its life.', { hp: 20 }, { flour: 1, salt: 1 }, 1);
dish('ration', 'Trail Ration', 55, 35, 'bread', '#a07c4e', '#d6bd8a', 'It keeps for a year. That should worry you.', { hp: 35 });
dish('grilled-fish', 'Grilled Fish', 70, 38, 'fish', '#c98a4a', '#f3dcb0', 'Crackly skin, a little salt, no conversation.', { hp: 60 }, { 'fish-perch': 1, salt: 1 }, 1);
dish('meadow-soup', 'Meadow Soup', 90, 42, 'food', '#9db85a', '#f2e6b8', 'Whatever was in the garden, now friends.', { hp: 80 }, { turnip: 1, carrot: 1 }, 1);
dish('mushroom-skillet', 'Mushroom Skillet', 100, 44, 'food', '#a8794f', '#e6c98f', 'The pan does the talking.', { hp: 90 }, { 'forest-mushroom': 2, egg: 1 }, 2);
dish('omelette', 'Fluffy Omelette', 90, 40, 'food', '#f4cf55', '#fff2bd', 'Folded once, with confidence.', { hp: 70, need: { fun: 4 } }, { egg: 2, milk: 1 }, 2);
dish('honey-cake', 'Honey Cake', 180, 30, 'bread', '#e8b04a', '#fff0c8', 'A slice for you, a slice for whoever is looking at you.', { hp: 60, sp: 15, need: { fun: 10 } }, { flour: 1, honey: 1, egg: 1 }, 3, ['sweet']);
dish('boar-roast', 'Thistle Roast', 220, 65, 'meat', '#a4532f', '#e9b878', 'Slow fire, long evening.', { hp: 160 }, { 'raw-meat': 2, potato: 1, salt: 1 }, 4, ['meat', 'warm']);
dish('fisher-stew', 'Harbour Stew', 260, 60, 'food', '#d57a4a', '#f7e1b5', 'Bram cries a little every time. The onions, he says.', { hp: 170 }, { 'fish-mackerel': 1, potato: 1, tomato: 1 }, 4);
dish('berry-tart', 'Strawberry Tart', 340, 34, 'bread', '#e0455c', '#f8dca8', 'Impossible to eat with dignity.', { hp: 90, sp: 30, need: { fun: 14 } }, { flour: 1, strawberry: 2, milk: 1 }, 5, ['sweet']);
dish('crab-bisque', 'Crab Bisque', 380, 55, 'food', '#ee9a63', '#fff0d8', 'Silky enough to make a guard sentimental.', { hp: 220, sp: 25 }, { 'crab-meat': 2, milk: 1, salt: 1 }, 5);
dish('spiced-skewers', 'Caravan Skewers', 320, 58, 'meat', '#b8502a', '#f2b84f', 'Eaten standing up, usually while laughing.', { hp: 190, buff: { id: 'might', seconds: 240, power: 5 } }, { 'raw-meat': 2, spice: 1 }, 5, ['spicy', 'meat']);
dish('date-loaf', 'Date Honey Loaf', 260, 45, 'bread', '#8a5530', '#dcae72', 'Dense, dark and oddly comforting.', { hp: 120, sp: 20 }, { flour: 1, 'oasis-date': 2, honey: 1 }, 4, ['sweet']);
dish('pumpkin-pie', 'Pumpkin Pie', 520, 52, 'bread', '#e1822f', '#f7dcae', 'Autumn, with a crust on it.', { hp: 200, sp: 40, need: { fun: 12 } }, { pumpkin: 1, flour: 1, egg: 1 }, 6, ['sweet']);
dish('frost-sorbet', 'Snowberry Sorbet', 480, 25, 'food', '#cfe2ff', '#8fa8ee', 'Served in a bowl that insists on staying cold.', { sp: 60, need: { fun: 16 }, buff: { id: 'clarity', seconds: 240, power: 6 } }, { snowberry: 3, honey: 1 }, 6, ['sweet']);
dish('char-supper', 'Lodge Char Supper', 900, 70, 'fish', '#e08f6a', '#dcecf8', 'Freydis judges people by whether they finish it.', { hp: 380, sp: 50 }, { 'fish-frostchar': 1, potato: 2, salt: 1 }, 7);
dish('koi-dumplings', 'Moonlit Dumplings', 1500, 72, 'food', '#f4ead8', '#cbb0e8', 'Folded in silence, eaten the same way.', { hp: 480, sp: 100, buff: { id: 'haste', seconds: 300, power: 8 } }, { 'fish-moonkoi': 1, flour: 2, spice: 1 }, 8);
dish('hearth-feast', 'The Hearth Feast', 3200, 100, 'meat', '#c4672f', '#ffd98a', 'A whole table of reasons to come home.', { hp: 900, sp: 150, need: { fun: 25, social: 10 }, buff: { id: 'might', seconds: 600, power: 10 } }, { 'raw-meat': 3, pumpkin: 1, 'fish-crownpike': 1, spice: 2 }, 10);
dish('herb-tea', 'Herb Tea', 40, 4, 'drink', '#9ab86a', '#f2f0d8', 'Solves small problems and shrinks large ones.', { sp: 12 }, { 'green-herb': 1 }, 1, ['drink', 'herb', 'cosy']);
dish('coffee', 'Black Coffee', 60, 3, 'drink', '#4b2f22', '#d8b58c', 'Hal calls it breakfast.', { sp: 10, need: { energy: 18, bladder: -10 } }, undefined, 0, ['drink']);
dish('ale', 'Kettle Ale', 45, 6, 'drink', '#d08a2c', '#fff2d0', 'Corvin sings better after one. He sings longer after three.', { hp: 10, need: { fun: 10, bladder: -12 } }, undefined, 0, ['drink']);
dish('plum-wine', 'Plum Wine', 260, 5, 'drink', '#8a2f5a', '#e8b4cc', 'For anniversaries, apologies and long views.', { sp: 15, need: { fun: 14, social: 5, bladder: -10 } }, undefined, 0, ['drink', 'romantic']);

/* ---------- Gifts ---------- */

const gift = (id, name, price, shape, colour, colour2, text, ...tags) => add('gift', id, name, price, 3, shape, colour, colour2, text, { tags });
gift('daisy-posy', 'Daisy Posy', 40, 'flower', '#fff6d8', '#f0b832', 'Picked on the way, and proud of it.', 'flower', 'nature');
gift('red-rose', 'Red Rose', 180, 'flower', '#c9283e', '#4d8a45', 'Subtle as a drum.', 'flower', 'romantic');
gift('honey-candy', 'Honey Candy', 60, 'food', '#f2b63c', '#ffffff', 'Wrapped in wax paper that never quite lets go.', 'sweet', 'handmade');
gift('chocolate-box', 'Box of Chocolates', 320, 'gift', '#6a3a28', '#e05a72', 'Twelve small decisions, all of them right.', 'sweet', 'romantic');
gift('poem-book', 'Book of Poems', 420, 'book', '#b8476a', '#f6e4c8', 'Someone has underlined the good parts.', 'book', 'romantic');
gift('old-tome', 'Annotated Tome', 700, 'book', '#5a4a7a', '#d8b860', 'The notes argue with the author, and win.', 'book', 'old', 'magic');
gift('joke-book', 'One Hundred Bad Jokes', 150, 'book', '#e8a23c', '#3f7ec0', 'There are ninety-seven. That is the best one.', 'book', 'funny');
gift('star-map', 'Star Map', 650, 'scroll', '#23305e', '#f6e08a', 'With one star circled and no explanation.', 'book', 'night', 'old');
gift('silver-comb', 'Silver Comb', 520, 'gift', '#d2dae2', '#8fa6c0', 'Heavy enough to feel like a compliment.', 'jewel', 'beauty', 'shiny');
gift('pearl-earrings', 'Pearl Earrings', 1400, 'gem', '#f8f2ea', '#d8b8c8', 'Two small moons, looking for company.', 'jewel', 'sea', 'shiny');
gift('ruby-brooch', 'Ruby Brooch', 2400, 'gem', '#d02b45', '#f0c95a', 'It glows a little when flattered.', 'jewel', 'beauty', 'shiny');
gift('perfume', 'Night Orchid Perfume', 480, 'potion', '#a06ac8', '#f3d9f2', 'One drop. The bottle is not a dare.', 'beauty', 'night');
gift('rose-soap', 'Rose Soap', 90, 'bath', '#f2a8b8', '#ffffff', 'Coralie presses the petals in by hand.', 'beauty', 'cosy', 'flower');
gift('music-box', 'Little Music Box', 760, 'music', '#b87a3c', '#f2dc9a', 'It knows one song and means every note.', 'music', 'handmade');
gift('carved-wolf', 'Carved Wolf', 260, 'wood', '#9a6a3e', '#d9b17c', 'Tobias gave it a kinder face than most.', 'handmade', 'nature');
gift('wool-scarf', 'Knitted Scarf', 240, 'cloth', '#b84a4a', '#f0e0c4', 'Long enough for two, if they stand close.', 'warm', 'cosy', 'handmade');
gift('sea-glass', 'Sea Glass', 110, 'gem', '#6fc7b4', '#d8f4ec', 'The sea spent forty years on this.', 'sea', 'shiny');
gift('fine-whetstone', 'Fine Whetstone', 300, 'ore', '#7f8c94', '#c8d2d6', 'A practical gift says a great deal.', 'weapon', 'tool');
gift('spice-box', 'Painted Spice Box', 380, 'gift', '#d2622c', '#f2c14e', 'Six little drawers and one warning.', 'spicy', 'handmade');
gift('odd-skull', 'Friendly Skull', 340, 'skull', '#ece4d0', '#7a5ab0', 'It seems pleased to be here.', 'creepy', 'old');
gift('white-lily', 'White Lily', 120, 'flower', '#ffffff', '#6fae5a', 'Quiet, tall and a little formal.', 'flower');
gift('plum-blossom', 'Plum Blossom', 260, 'flower', '#f4b8cc', '#6a4434', 'Blooms in the snow, out of pure nerve.', 'flower');
gift('ghost-orchid', 'Ghost Orchid', 900, 'flower', '#e6f2ea', '#7fa88f', 'It was not there a moment ago.', 'flower', 'night');
gift('sun-peach', 'Sun Peach', 130, 'fruit', '#f8a860', '#f2d070', 'Ripe for one afternoon a year.', 'fruit', 'sweet');
gift('almond-cake', 'Almond Cake', 240, 'bread', '#e8c890', '#fff4dc', 'Gone before the plate lands.', 'sweet');
gift('venison-roast', 'Venison Roast', 420, 'meat', '#8a3f2a', '#e0a878', 'Juniper berries, black pepper, patience.', 'meat');
gift('smoked-ham', 'Smoked Ham', 380, 'meat', '#d06a5a', '#f8d8c0', 'Hung over applewood for a month.', 'meat');
gift('pepper-stew', 'Pepper Stew', 180, 'food', '#c83a24', '#f0a03a', 'The first spoon is a greeting. The second is a dare.', 'spicy', 'warm');
gift('honey-mead', 'Honey Mead', 220, 'drink', '#f0b43a', '#fff0b8', 'Summer, with the lid on.', 'drink', 'sweet');
gift('black-tea', 'Black Tea', 140, 'drink', '#7a3a22', '#e8c8a0', 'Strong enough to hold an opinion.', 'drink', 'cosy');
gift('aged-brandy', 'Aged Brandy', 1200, 'drink', '#a8541e', '#f2c070', 'Older than the argument it will settle.', 'drink', 'old');
gift('saffron', 'Saffron', 600, 'herb', '#e0522a', '#f8b83a', 'Worth its weight in patience.', 'spicy');
gift('illuminated-psalter', 'Illuminated Psalter', 1100, 'book', '#2f4a8a', '#f0c84a', 'There is a snail jousting in the margin.', 'book', 'old');
gift('forbidden-tome', 'Forbidden Tome', 2600, 'book', '#3a1f3a', '#d0485a', 'The library insists it does not own this.', 'book', 'old', 'magic');
gift('antique-map', 'Antique Map', 900, 'scroll', '#d8c08a', '#8a5a34', 'Half of it is wrong, beautifully.', 'old', 'book');
gift('silver-flute', 'Silver Flute', 1300, 'music', '#dce4ee', '#8fa0c0', 'Birds stop to take notes.', 'music', 'shiny');
gift('pearl-necklace', 'Pearl Necklace', 2800, 'gem', '#f8f0ea', '#c8a8b8', 'Forty small moons on a string.', 'jewel', 'sea', 'shiny');
gift('black-pearl', 'Black Pearl', 2200, 'gem', '#3a3a4a', '#a8a0d0', 'The oyster was a poet.', 'jewel', 'sea');
gift('gold-bracelet', 'Gold Bracelet', 2000, 'ring', '#f0c040', '#a86a1e', 'It jingles exactly as much as you want it to.', 'jewel', 'shiny');
gift('sea-shell-comb', 'Seashell Comb', 340, 'shell', '#f4d8cc', '#6fb8c0', 'Leaves a little salt in the hair.', 'sea', 'beauty', 'handmade');
gift('rose-oil', 'Rose Oil', 450, 'potion', '#e88aa0', '#fbe6e0', 'Nine hundred petals, one small bottle.', 'beauty', 'flower', 'bath');
gift('desert-silk', 'Desert Silk', 1000, 'cloth', '#d8743a', '#f6d8a0', 'It pours.', 'cloth', 'shiny');
gift('brass-lamp', 'Brass Oil Lamp', 700, 'lamp', '#d0a040', '#8a5a24', 'Nobody lives in it. Amrita has asked.', 'old', 'shiny', 'fire');
gift('snow-globe', 'Snow Globe', 520, 'gem', '#dcecf8', '#8a5a44', 'A very small winter, with nowhere to go.', 'cosy', 'handmade');
gift('storm-glass', 'Storm Glass', 640, 'wind', '#a8d8e8', '#5a6a9a', 'The crystals inside know about tomorrow.', 'shiny', 'tool');
gift('fox-mask', 'Fox Mask', 380, 'hat', '#f0ece4', '#d8542e', 'Whoever wears it is not to blame.', 'funny', 'handmade');
gift('star-iron', 'Star Iron', 1500, 'ore', '#5a6a8a', '#d8e8ff', 'It rings a note nobody has named.', 'shiny', 'weapon', 'fire');
gift('silver-sword', 'Silver Ceremony Sword', 3000, 'sword', '#e4ebf2', '#5a78b0', 'Too pretty to fight with. That is the point of it.', 'weapon', 'shiny');
gift('hawk-feather', 'Hawk Feather', 200, 'feather', '#a8683a', '#f0e0c0', 'Left on a branch, as if on purpose.', 'trophy', 'nature');
gift('boar-tusk-trophy', 'Mounted Boar Tusk', 460, 'bone', '#f0e6cc', '#6a4428', 'The plaque says: he started it.', 'trophy');
gift('trophy-moss', 'Mossback Claw', 1500, 'bone', '#4f6a3a', '#e6dcb8', 'Flowers grow along the edge of it.', 'trophy');
gift('fine-fishing-rod', 'Fine Fishing Rod', 900, 'staff', '#8a5a34', '#d8e4ee', 'Light, whippy and full of excuses.', 'tool');
gift('fine-chisel', 'Fine Chisel', 560, 'dagger', '#cfd6dc', '#8a5230', 'It takes off exactly what you meant.', 'tool');
gift('copper-pan', 'Copper Pan', 640, 'shield', '#d07a48', '#5a3a2a', 'Heats evenly. Rings beautifully. Do not test the second one.', 'tool');
gift('promise-ring', 'Promise Ring', 8000, 'ring', '#f2c94c', '#ffffff', 'Plain gold, engraved on the inside where only one person will read it.', 'jewel', 'promise');

/* ---------- Materials ---------- */

const material = (id, name, price, shape, colour, colour2, text, extra = {}) =>
  add('material', id, name, price, 3, shape, colour, colour2, text, { tags: ['material'], ...extra });
material('ore-rough', 'Rough Starore', 220, 'ore', '#7c8794', '#b8d0e8', 'Fell from the sky and is still sulking. Refines weapons up to level 2.');
material('ore-fine', 'Fine Starore', 1400, 'ore', '#9fc3ee', '#ffffff', 'Starore that has forgiven everyone. Refines armour and the best weapons.', { recipe: { 'ore-rough': 5, coal: 2 }, craft: 'smithing', skill: 4 });
material('iron-lump', 'Iron Lump', 90, 'ore', '#8a7d74', '#c9beb4', 'Dull now. Ask Tamsin about later.');
material('coal', 'Coal', 50, 'ore', '#2f2d30', '#6a5f5a', 'Old forest, new job.');
material('moon-silver', 'Moon Silver', 1100, 'ore', '#dfe6f2', '#a6b2d8', 'Cold to the touch even in the forge.');
material('star-dust', 'Star Dust', 400, 'star', '#f6e7a2', '#a9c4ff', 'Keep it corked, or the room gets ideas.');
material('green-herb', 'Green Herb', 24, 'herb', '#5c9c48', '#c2dc8a', 'Grows wherever something bad grew first.', { tags: ['herb'] });
material('blue-herb', 'Blue Herb', 110, 'herb', '#4f7fd0', '#bcd6f5', 'Drinks starlight, sulks at noon.', { tags: ['herb'] });
material('empty-bottle', 'Empty Bottle', 10, 'potion', '#d6e6e8', '#ffffff', 'Full of possibility.');
material('ember-shard', 'Ember Shard', 420, 'flame', '#ee6a2c', '#ffd36a', 'Warm in the pocket. Check the pocket often.');
material('frost-shard', 'Frost Shard', 420, 'ice', '#9fd4f2', '#ffffff', 'It has never once melted, and is smug about it.');
material('gale-shard', 'Gale Shard', 420, 'wind', '#a8e0b4', '#f2fff2', 'Whistles when nobody else does.');
material('stone-shard', 'Stone Shard', 420, 'gem', '#a98a52', '#e2cf9a', 'The heaviest small thing you will ever hold.');

/* ---------- Loot: what monsters leave behind ---------- */

const loot = (id, name, price, shape, colour, colour2, text) =>
  add('loot', id, name, price, 1, shape, colour, colour2, text, { tags: id.startsWith('trophy-') ? ['loot', 'trophy'] : ['loot'] });
loot('dew-drop', 'Dew Bead', 10, 'gem', '#8fd0e8', '#ffffff', 'Wobbles, but never breaks.');
loot('soft-fur', 'Soft Fur', 16, 'cloth', '#e8dcc6', '#c2a98a', 'A pillow in progress.');
loot('leaf-scrap', 'Nibbled Leaf', 14, 'leaf', '#7fae4a', '#c8de8a', 'Somebody was not finished.');
loot('spore-cap', 'Spore Cap', 24, 'food', '#c9574a', '#f7ecd8', 'Do not sneeze near it.');
loot('bristle', 'Stiff Bristle', 36, 'feather', '#6d4c34', '#b08a62', 'Half brush, half weapon.');
loot('bark-chip', 'Living Bark', 48, 'wood', '#7a5a3a', '#7fae52', 'Still growing, out of stubbornness.');
loot('shiny-shell', 'Polished Shell', 60, 'shell', '#b9872e', '#f2d98a', 'You can see your face in it, upside down.');
loot('wolf-fang', 'Wolf Fang', 76, 'bone', '#f2ead6', '#b8a888', 'Hunters wear one per close call.');
loot('spider-silk', 'Spider Silk', 90, 'cloth', '#e4e8ee', '#a8b0c2', 'Light as breath, strong as a grudge.');
loot('owl-feather', 'Hush Feather', 84, 'feather', '#a58a6a', '#f0e4cc', 'Makes no sound, even when dropped on a bell.');
loot('bat-wing', 'Sooty Wing', 54, 'wing', '#4a4048', '#8a7a86', 'Leaves a mark on everything.');
loot('pebble-heart', 'Pebble Heart', 70, 'heart', '#8f8a80', '#d8cfb8', 'It ticks, very slowly.');
loot('old-bone', 'Old Bone', 96, 'bone', '#dcd2b8', '#9a8e74', 'Its owner has stopped needing it.');
loot('crab-claw', 'Crab Claw', 110, 'shell', '#d8633f', '#f8c8a4', 'Still opinionated.');
loot('sea-scale', 'Sea Scale', 124, 'shell', '#5fa3b8', '#cfeef2', 'Smells faintly of far away.');
loot('jelly-bell', 'Jelly Bell', 130, 'charm', '#b3a6ec', '#f0eaff', 'Rings if you flick it. Please do not flick it.');
loot('venom-fang', 'Venom Fang', 150, 'poison', '#7aa83c', '#e9f0c4', 'Store it pointing away from you.');
loot('cactus-spine', 'Cactus Spine', 160, 'arrow', '#6f9a4c', '#e8e2b0', 'The desert\'s idea of a handshake.');
loot('scorpion-tail', 'Glass Tail', 190, 'gem', '#e07a3a', '#ffe0b0', 'Heat turned its sting to amber glass.');
loot('sun-scale', 'Sun Scale', 210, 'shell', '#f0b13a', '#fff0a8', 'Warm at midnight.');
loot('grave-dust', 'Grave Dust', 230, 'cloth', '#8a8896', '#d2d0dc', 'Settles on a room like bad news.');
loot('wisp-wax', 'Wisp Wax', 240, 'flame', '#a8e4e0', '#ffffff', 'Burns blue for exactly as long as you need it.');
loot('plate-scrap', 'Haunted Plate', 280, 'armour', '#7f8894', '#c8a45a', 'It flinches at loud noises.');
loot('dull-eye', 'Clouded Eye', 260, 'eye', '#b8b0d8', '#5a4a8a', 'It is not looking at you. Not any more.');
loot('bog-gland', 'Bog Gland', 300, 'poison', '#7d9a3e', '#d8e08a', 'The smell introduces itself first.');
loot('gloom-spore', 'Gloom Spore', 310, 'food', '#6a4f8a', '#cfb8ea', 'Glows brighter when you are sad.');
loot('drowned-root', 'Drowned Root', 340, 'wood', '#4f4a3a', '#8fa07a', 'It remembers every footstep above it.');
loot('winter-pelt', 'Winter Pelt', 420, 'cloth', '#eef4fa', '#a8bcd2', 'Thick enough to nap in. People have.');
loot('frost-fang', 'Rime Fang', 460, 'bone', '#c8e6f8', '#7fb0d8', 'Your breath fogs when you hold it.');
loot('sentry-rune', 'Sentry Rune', 640, 'gem', '#c8a85a', '#7fd6c8', 'One word, over and over: stay.');
loot('glyph-feather', 'Glyph Feather', 660, 'feather', '#f6e6a8', '#ffffff', 'Written on both sides, in light.');
loot('ivory-claw', 'Ivory Claw', 720, 'bone', '#fbf4e2', '#d8b46a', 'So sharp it hums.');
loot('ember-ash', 'Restless Ash', 800, 'flame', '#8a4a3a', '#ffb05a', 'It wants to be a fire again.');
loot('night-scale', 'Night Scale', 900, 'shell', '#3a2f55', '#8f6fd8', 'Drinks the light out of a room.');
loot('trophy-gravel', 'Gravelmaw Core', 1600, 'gem', '#b86a3a', '#ffd38a', 'Warm, heavy and still a little hungry.');
loot('trophy-knell', 'Silent Clapper', 7000, 'charm', '#5a5a7a', '#d8d4f0', 'Swing it, and every other sound stops.');
loot('trophy-rime', 'Rimewing Crest', 14000, 'ice', '#9fd8f8', '#f2fbff', 'Snow falls around it, indoors or out.');
loot('trophy-dark', 'The Last Shadow', 50000, 'moon', '#2a1f3d', '#e0528a', 'All that is left of a very long hunger.');

/* ---------- Ammunition ---------- */

const arrows = (id, name, price, atk, element, colour, text) =>
  add('ammo', id, name, price, 0.1, 'arrow', colour, '#c9a878', text, { atk, element });
arrows('arrow', 'Wooden Arrow', 2, 10, 'neutral', '#b08a5a', 'Goes where you point it, more or less.');
arrows('arrow-iron', 'Iron Arrow', 5, 20, 'neutral', '#9aa2aa', 'Goes where you point it, and then further.');
arrows('arrow-star', 'Starore Arrow', 14, 32, 'neutral', '#a9c8ee', 'Wren only sells these to people she likes.');
arrows('arrow-fire', 'Ember Arrow', 8, 22, 'fire', '#ee6a2c', 'Mind the thatch.');
arrows('arrow-frost', 'Frost Arrow', 8, 22, 'water', '#7fc4ec', 'Keep your fingers off the tip.');
arrows('arrow-gale', 'Gale Arrow', 8, 22, 'wind', '#8fd6a0', 'You hear it leave twice.');
arrows('arrow-stone', 'Flint Arrow', 8, 22, 'earth', '#a98a52', 'Flies like a brick, lands like one too.');
arrows('arrow-venom', 'Venom Arrow', 10, 20, 'poison', '#86b03c', 'A small wound with a long memory.');
arrows('arrow-silver', 'Silver Arrow', 12, 24, 'holy', '#f0ead0', 'The restless dead find it very final.');
arrows('arrow-dusk', 'Dusk Arrow', 12, 24, 'shadow', '#5a4a7a', 'Casts a shadow longer than itself.');

/* ---------- Weapons ----------
 * Attack grows with level along one line, times what the kind is worth. Row: level, id, name, card slots, colours, text, extras. */

const gearPrice = (lv, worth = 1) => Math.round((60 + lv * lv * 14) * worth / 10) * 10;
const KINDS = { // [attack, magic attack, weight, reach in cells]
  dagger: [0.75, 0, 35, 1.5], sword: [1, 0, 55, 1.5], greatsword: [1.45, 0, 130, 1.8], spear: [1.15, 0, 90, 2.6], axe: [1.35, 0, 120, 1.5], mace: [0.95, 0, 80, 1.5],
  staff: [0.5, 1, 45, 1.5], bow: [0.8, 0, 55, 6], knuckle: [0.75, 0, 35, 1.5], katar: [1.05, 0, 70, 1.5], instrument: [0.75, 0.3, 60, 1.5], book: [0.8, 0.5, 60, 1.5],
};
const weaponLevel = lv => (lv < 15 ? 1 : lv < 40 ? 2 : lv < 65 ? 3 : 4);

function weapons(kind, rows) {
  const [power, magic, weight, range] = KINDS[kind];
  for (const [lv, id, name, slots, colour, colour2, text, extra = {}] of rows) {
    add('gear', id, name, gearPrice(lv, extra.element ? 1.3 : 1), Math.round(weight * (1 + lv / 150)), kind, colour, colour2, text, {
      slot: 'weapon', weapon: kind, atk: Math.round((25 + 1.9 * lv) * power * (extra.element ? 0.92 : 1)),
      ...(magic && { matk: Math.round((8 + 1.3 * lv) * magic) }), range, lv, weaponLv: weaponLevel(lv), jobs: null, slots, element: 'neutral', ...extra,
    });
  }
}

weapons('dagger', [
  [1, 'paring-knife', 'Paring Knife', 3, '#c8ced4', '#8a5a34', 'It has only ever fought carrots.'],
  [14, 'fox-dirk', 'Fox Dirk', 2, '#d0d6dc', '#c8682e', 'Quick, narrow and a little rude.', { bonus: { agi: 1 } }],
  [28, 'gutter-kiss', 'Gutter Kiss', 1, '#9ab0a0', '#4a3a4a', 'Found in an alley. Leave it at that.', { element: 'poison', bonus: { effectOnHit: { id: 'poison', percent: 8 } } }],
  [42, 'crescent-knife', 'Crescent Knife', 2, '#dfe6f2', '#5a6ab0', 'Curved like a smile that knows something.', { bonus: { crit: 8 } }],
  [60, 'weaver-needle', 'Weaver\'s Needle', 1, '#e8ecf4', '#6a4a7a', 'Sews things shut. Opens them, too.', { bonus: { flee: 10, aspd: 4 } }],
  [84, 'last-whisper', 'Last Whisper', 2, '#4a3a6a', '#e0528a', 'You never hear the second word.', { element: 'shadow', bonus: { agi: 3, crit: 12 } }],
]);
weapons('sword', [
  [1, 'practice-sword', 'Practice Sword', 3, '#b88a5a', '#7a5230', 'Wood, with a very serious handle.'],
  [12, 'militia-sword', 'Militia Sword', 3, '#c2cad2', '#8a4a3a', 'Hal has one just like it, and three dents to match.'],
  [24, 'river-blade', 'River Blade', 2, '#a8d0e8', '#3f6f9a', 'Never quite dries.', { element: 'water' }],
  [36, 'steel-longblade', 'Steel Longblade', 3, '#dbe2e8', '#4f5a68', 'Honest work from Tamsin\'s second-best mood.'],
  [50, 'ember-tongue', 'Ember Tongue', 1, '#f08a3a', '#7a2a1a', 'It licks its scabbard.', { element: 'fire', bonus: { effectOnHit: { id: 'burn', percent: 6 } } }],
  [68, 'oathbound', 'Oathbound', 2, '#f2ead0', '#c8a03a', 'It gets heavier when you lie.', { element: 'holy', bonus: { vit: 3, vsRace: { undead: 15 } } }],
  [88, 'hearthlight', 'Hearthlight', 2, '#ffdf9a', '#d0592a', 'Reforged from the first hearth\'s poker, or so the song goes.', { bonus: { str: 4, atkPct: 6, vsElement: { shadow: 20 } } }],
]);
weapons('greatsword', [
  [3, 'barn-beam', 'Barn Beam', 2, '#a8794a', '#5e4028', 'Technically lumber.'],
  [22, 'field-cleaver', 'Field Cleaver', 2, '#b8c0c6', '#6a5a44', 'For very tall wheat.'],
  [38, 'gravedigger', 'Gravedigger', 1, '#8a929a', '#4a3a34', 'It does both halves of the job.', { bonus: { vsRace: { undead: 20 } } }],
  [54, 'stormsplitter', 'Stormsplitter', 1, '#b8e8c8', '#3f7a6a', 'Thunder is just it saying hello.', { element: 'wind' }],
  [72, 'giant-toothpick', 'Giant\'s Toothpick', 2, '#e6dcc0', '#8a6a3a', 'The giant wants it back. No hurry.', { bonus: { str: 4, vsSize: { large: 15 } } }],
  [90, 'world-hinge', 'Hinge of the World', 1, '#c8b8f0', '#4a3f7a', 'Swing it, and the horizon creaks.', { bonus: { str: 5, crit: 10, atkPct: 8 } }],
]);
weapons('spear', [
  [2, 'boar-pole', 'Boar Pole', 3, '#9a7a4e', '#c8ced4', 'The pole is the important part. It is the far part.'],
  [18, 'guard-spear', 'Guard Spear', 2, '#c2cad2', '#3f5a8a', 'Mostly for leaning on.'],
  [34, 'reef-trident', 'Reef Trident', 2, '#6fb8c8', '#e8d8a8', 'Three points, all of them good.', { element: 'water' }],
  [48, 'tusk-lance', 'Tusk Lance', 2, '#efe4c8', '#8a4a34', 'Charge first, apologise later.', { bonus: { vsSize: { medium: 12 } } }],
  [66, 'glacier-pike', 'Glacier Pike', 1, '#c8e8fa', '#5f8fc0', 'Leaves frost on the air.', { element: 'water', bonus: { effectOnHit: { id: 'freeze', percent: 5 } } }],
  [86, 'dawnspire', 'Dawnspire', 2, '#ffe6a0', '#e0803a', 'Points at the sunrise when set down.', { element: 'holy', bonus: { str: 3, vit: 3, vsRace: { demon: 20 } } }],
]);
weapons('axe', [
  [1, 'kindling-hatchet', 'Kindling Hatchet', 3, '#aab2b8', '#8a5a34', 'Has never lost to a log.'],
  [16, 'logger-axe', 'Logger\'s Axe', 2, '#b8c0c6', '#9a4a34', 'Tobias would like it back by winter.'],
  [32, 'miner-crescent', 'Miner\'s Crescent', 2, '#c89a5a', '#4a4a52', 'One side for rock, one side for what lives in it.', { element: 'earth' }],
  [47, 'red-harvest', 'Red Harvest', 1, '#c8483a', '#5a3a34', 'The barn it came from has been repainted.', { bonus: { effectOnHit: { id: 'bleed', percent: 10 } } }],
  [64, 'avalanche-axe', 'Avalanche Axe', 1, '#d8ecf8', '#6a86a8', 'Swing it downhill.', { bonus: { str: 3, vsSize: { large: 12 } } }],
  [82, 'furnace-heart', 'Furnace Heart', 2, '#f0702c', '#3a2a2a', 'There is a small angry forge in the handle.', { element: 'fire', bonus: { str: 4, atkPct: 5 } }],
]);
weapons('mace', [
  [1, 'soup-ladle', 'Iron Ladle', 3, '#a8b0b6', '#6a7278', 'Stern, but fair.'],
  [15, 'chapel-mace', 'Chapel Mace', 2, '#d8c890', '#8a7a5a', 'Blessed are the thorough.'],
  [30, 'bell-hammer', 'Bell Hammer', 2, '#c8a03a', '#6a4a2a', 'Every hit is on the hour.', { bonus: { effectOnHit: { id: 'stun', percent: 6 } } }],
  [46, 'morning-thistle', 'Morning Thistle', 2, '#8fae6a', '#c86aa0', 'Prettier than the bruise.', { bonus: { vit: 2 } }],
  [63, 'vesper-star', 'Vesper Star', 1, '#f6efc8', '#a89a5a', 'Lights the room, one way or another.', { element: 'holy', bonus: { int: 2, vsElement: { shadow: 15 } } }],
  [80, 'mountain-knock', 'Mountain Knock', 2, '#a08a6a', '#5a4a3a', 'The mountain always answers.', { bonus: { str: 3, vit: 3, effectOnHit: { id: 'stun', percent: 8 } } }],
]);
weapons('staff', [
  [1, 'driftwood-staff', 'Driftwood Wand', 3, '#a8845a', '#7fc8d8', 'The sea taught it one trick.'],
  [14, 'apprentice-staff', 'Apprentice Staff', 2, '#8a6a4a', '#8f7be0', 'Comes with a burn mark. Not yours, yet.', { bonus: { int: 1 } }],
  [28, 'frostknot-staff', 'Frostknot Staff', 2, '#a8c8e0', '#e8f6ff', 'Tied around a winter.', { bonus: { int: 2 } }],
  [44, 'owl-staff', 'Owl Staff', 1, '#9a7a54', '#f0d080', 'Turns its head when you are not looking.', { bonus: { int: 3, dex: 1 } }],
  [62, 'comet-rod', 'Comet Rod', 1, '#3f4a8a', '#ffb05a', 'Aim up. Wait. Step aside.', { bonus: { int: 4, matkPct: 5 } }],
  [85, 'first-ember', 'Staff of the First Ember', 1, '#d0592a', '#ffe6a0', 'It was a torch once, and the only one.', { bonus: { int: 6, sp: 120, matkPct: 10 } }],
]);
weapons('bow', [
  [1, 'willow-bow', 'Sapling Bow', 3, '#a8845a', '#e8dcc0', 'Bends easily. Forgives often.'],
  [13, 'hunter-bow', 'Hunter\'s Bow', 3, '#8a5a34', '#d8c8a0', 'Wren cut the grip to fit a smaller hand, then a bigger one.'],
  [26, 'horn-bow', 'Horn Bow', 2, '#d8c8a0', '#6a4a34', 'Two halves of one argument, strung together.', { bonus: { dex: 1 } }],
  [40, 'gull-bow', 'Gullwing Bow', 2, '#e8ecf0', '#5f8fb8', 'Cries a little on the draw.', { bonus: { dex: 2, crit: 5 } }],
  [58, 'viper-bow', 'Viper Bow', 1, '#6f9a3c', '#2f4a2a', 'The string hisses back.', { bonus: { dex: 2, effectOnHit: { id: 'poison', percent: 10 } } }],
  [83, 'skyhook', 'Skyhook', 2, '#a8d0f8', '#f0d070', 'Somewhere a star is missing.', { bonus: { dex: 5, hit: 15, atkPct: 5 } }],
]);
weapons('knuckle', [
  [4, 'cloth-wraps', 'Cloth Wraps', 3, '#e8dcc6', '#b85a4a', 'Mostly for the look of it.'],
  [20, 'brass-knuckles', 'Brass Grips', 2, '#d0a040', '#7a5a2a', 'Four rings, one opinion.'],
  [37, 'bear-gloves', 'Mossbear Gloves', 2, '#6a5a3a', '#e6dcb8', 'Hugs not included.', { bonus: { vit: 2 } }],
  [55, 'thunder-palms', 'Thunder Palms', 1, '#a8e0b4', '#4a5a9a', 'Clap once.', { element: 'wind', bonus: { aspd: 4 } }],
  [78, 'quiet-fists', 'Quiet Fists', 2, '#f2ead6', '#7a86a8', 'The sound comes later, from the other side of the wall.', { bonus: { str: 3, agi: 3, crit: 8 } }],
]);
weapons('katar', [
  [5, 'bramble-claws', 'Bramble Claws', 3, '#7a9a4a', '#5a3a2a', 'Borrowed from a hedge.'],
  [23, 'alley-katar', 'Alley Katar', 2, '#b0b8c0', '#5a4a5a', 'For short, frank discussions.'],
  [41, 'stinger-katar', 'Stinger Katar', 1, '#e0903a', '#3a2a2a', 'Two stings are better.', { element: 'poison', bonus: { effectOnHit: { id: 'poison', percent: 10 } } }],
  [59, 'mantis-katar', 'Mantis Katar', 2, '#8fc86a', '#2f5a3a', 'Prays before every meal.', { bonus: { crit: 12, agi: 2 } }],
  [81, 'eclipse-katar', 'Eclipse Pair', 1, '#4a3a6a', '#f0c060', 'One for the sun, one for the moon.', { bonus: { agi: 4, atkPct: 6, vsRace: { dragon: 15 } } }],
]);
weapons('instrument', [
  [3, 'cracked-lute', 'Cracked Lute', 3, '#b87a3c', '#5e3a22', 'In tune with itself, if nothing else.'],
  [21, 'tavern-lute', 'Tavern Lute', 2, '#c8883a', '#f0d8a0', 'Corvin\'s spare. He misses it already.'],
  [39, 'reed-harp', 'Reed Harp', 2, '#9ab86a', '#e8e0b0', 'The marsh hums along.', { bonus: { dex: 1, int: 1 } }],
  [57, 'shell-lyre', 'Shell Lyre', 1, '#8fd0d8', '#f8d8d0', 'Every song on it has a tide.', { element: 'water', bonus: { int: 2, sp: 60 } }],
  [79, 'heartstring', 'Heartstring', 2, '#d0485a', '#f6e0b8', 'Plays the song you were avoiding.', { bonus: { dex: 4, int: 3, sp: 100 } }],
]);
weapons('book', [
  [4, 'school-primer', 'Heavy Primer', 3, '#8a4a34', '#e8d8b0', 'Knowledge hurts, at this speed.'],
  [19, 'hymnal', 'Travelling Hymnal', 2, '#5a6a9a', '#f0e6c8', 'Page forty has saved lives.'],
  [35, 'bestiary', 'Field Bestiary', 2, '#6a8a4a', '#e0d0a0', 'Bites back.', { bonus: { vsRace: { beast: 15 } } }],
  [56, 'stormbound-codex', 'Stormbound Codex', 1, '#4a7a8a', '#d8f0c8', 'Do not read aloud under a tree.', { element: 'wind', bonus: { int: 2 } }],
  [77, 'unwritten-book', 'The Unwritten Book', 2, '#f4efe2', '#7a5ab0', 'Blank, until you hit someone with it.', { bonus: { int: 4, str: 2, matkPct: 5 } }],
]);

/* ---------- Armour and what goes with it ---------- */

const FIGHTERS = ['swordsman', 'knight', 'crusader', 'merchant', 'blacksmith', 'alchemist'];
const CASTERS = ['mage', 'wizard', 'sage', 'acolyte', 'priest', 'monk'];
const SCOUTS = ['archer', 'hunter', 'bard', 'thief', 'assassin', 'rogue'];

function wear(slot, shape, weight, worth, rows) {
  for (const [lv, id, name, def, slots, colour, colour2, text, extra = {}] of rows) {
    add('gear', id, name, gearPrice(lv, worth), Math.round(weight * (1 + def / 6)), extra.shape ?? shape, colour, colour2, text,
      { slot, def, mdef: 0, lv, jobs: null, slots, ...extra });
    delete ITEMS[id].shape;
  }
}

wear('shield', 'shield', 40, 0.7, [
  [1, 'barrel-lid', 'Barrel Lid', 2, 0, '#9a6a3e', '#c8ced4', 'Smells of pickles. Stops arrows.'],
  [16, 'round-shield', 'Round Shield', 3, 1, '#a84a3a', '#d8c08a', 'Painted by someone who believed in it.'],
  [27, 'warding-slate', 'Warding Slate', 2, 0, '#5a6a7a', '#c8d8f0', 'Chalk it with a prayer, or a shopping list.', { mdef: 6 }],
  [38, 'tower-shield', 'Tower Shield', 5, 1, '#7a8a9a', '#c8a03a', 'A door that goes places.', { jobs: FIGHTERS }],
  [60, 'mirror-shield', 'Still Water Shield', 4, 0, '#cfe2f0', '#5f8fc0', 'Whatever comes at it sees itself first.', { mdef: 12 }],
  [82, 'dawnwall', 'Dawnwall', 7, 1, '#f6e0a0', '#c86a3a', 'Nothing dark has ever got past it.', { jobs: FIGHTERS, bonus: { hpPct: 5, resist: { shadow: 20 } } }],
]);
wear('armour', 'armour', 35, 1, [
  [1, 'cotton-shirt', 'Cotton Shirt', 1, 0, '#f0e6d2', '#7a9ab8', 'Someone washed it for you. That is a kind of armour.', { shape: 'robe' }],
  [8, 'padded-coat', 'Padded Coat', 2, 1, '#8a7a5a', '#c8b48a', 'Quilted by somebody\'s worried aunt.'],
  [16, 'leather-vest', 'Leather Vest', 3, 1, '#8a5a34', '#c8925a', 'Creaks when you lie.'],
  [18, 'student-robe', 'Student Robe', 2, 1, '#5a6ab0', '#e8dcc0', 'The sleeves hold two notes and a biscuit.', { shape: 'robe', mdef: 4, jobs: CASTERS }],
  [28, 'chainmail', 'Ringmail', 5, 1, '#a8b0b8', '#6a727a', 'Four thousand small promises.', { jobs: FIGHTERS }],
  [30, 'forest-jerkin', 'Forest Jerkin', 4, 1, '#5a7a3a', '#a8884a', 'Leaves notice you less.', { jobs: SCOUTS, bonus: { flee: 5 } }],
  [46, 'plate-armour', 'Knight\'s Plate', 8, 1, '#c8d0d8', '#3f5a8a', 'Getting in takes ten minutes. Getting out is the squire\'s problem.', { jobs: FIGHTERS }],
  [46, 'moonsilk-robe', 'Moonsilk Robe', 3, 1, '#c8c0f0', '#5a4a9a', 'Woven at night by people with excellent eyes.', { shape: 'robe', mdef: 10, jobs: CASTERS, bonus: { int: 2 } }],
  [48, 'shadow-leathers', 'Dusk Leathers', 5, 1, '#3f3a4a', '#8a6a9a', 'Pockets inside the pockets.', { jobs: SCOUTS, bonus: { agi: 2, flee: 5 } }],
  [55, 'lodge-furs', 'Lodge Furs', 5, 1, '#e8eef4', '#7a5a44', 'Freydis stitched the hood wide, for ears.', { bonus: { resist: { water: 25 } } }],
  [72, 'drakehide-coat', 'Drakehide Coat', 7, 1, '#5a7ab0', '#d8e8f8', 'Still warm on the inside.', { bonus: { hpPct: 5, resist: { fire: 15, water: 15 } } }],
  [84, 'runed-plate', 'Runed Plate', 10, 1, '#d8b45a', '#4a3f6a', 'Each rune is the name of someone who came back.', { jobs: FIGHTERS, bonus: { vit: 3, hpPct: 8 } }],
  [84, 'starweave-robe', 'Starweave Robe', 5, 1, '#2f3a7a', '#f6e08a', 'On a clear night it is slightly wrong about the constellations.', { shape: 'robe', mdef: 18, jobs: CASTERS, bonus: { int: 4, spPct: 10 } }],
  [84, 'windshadow-garb', 'Windshadow Garb', 7, 1, '#4a5a5a', '#a8e0c8', 'You feel it leave the room before you do.', { jobs: SCOUTS, bonus: { agi: 4, flee: 12 } }],
]);
wear('cloak', 'cloak', 20, 0.6, [
  [1, 'travel-cloak', 'Travel Cloak', 1, 0, '#7a6a4a', '#b8a078', 'Blanket by night.'],
  [18, 'wool-mantle', 'Wool Mantle', 2, 1, '#a84a4a', '#e8d8b8', 'Itchy at the neck, brave at the shoulders.'],
  [40, 'gale-cape', 'Gale Cape', 2, 1, '#8fc8a8', '#e8f8e8', 'Billows even indoors.', { bonus: { flee: 10 } }],
  [58, 'cinder-mantle', 'Cinder Mantle', 3, 1, '#b84a2a', '#f0b05a', 'Fire has already met it, and moved on.', { bonus: { resist: { fire: 20 } } }],
  [83, 'nightfall-cape', 'Nightfall Cape', 4, 1, '#2f2a4a', '#8f7be0', 'Lined with an actual evening.', { mdef: 5, bonus: { flee: 12, resist: { shadow: 15 } } }],
]);
wear('shoes', 'shoes', 15, 0.6, [
  [1, 'rope-sandals', 'Rope Sandals', 1, 0, '#c8a878', '#8a6a44', 'Your toes will meet the world.'],
  [12, 'leather-boots', 'Leather Boots', 2, 1, '#7a5230', '#b8884a', 'Broken in by someone else\'s adventures.'],
  [33, 'swift-shoes', 'Swift Shoes', 2, 1, '#5fa8c8', '#f0f4f8', 'They want to go. They always want to go.', { bonus: { speed: 8 } }],
  [52, 'iron-greaves', 'Iron Greaves', 4, 1, '#8a929a', '#5a4a3a', 'Announce you well in advance.', { shape: 'boot', bonus: { hpPct: 4 } }],
  [56, 'snow-boots', 'Snow Boots', 3, 1, '#e8eef4', '#8a5a44', 'Fur side in. Pell learned that slowly.', { shape: 'boot', bonus: { resist: { water: 10 }, vit: 1 } }],
  [78, 'cloudstep-boots', 'Cloudstep Boots', 4, 1, '#d8e8f8', '#f0c86a', 'Leave no prints, only rumours.', { shape: 'boot', bonus: { speed: 12, agi: 2 } }],
]);
wear('head', 'hat', 10, 0.6, [
  [1, 'straw-hat', 'Straw Hat', 1, 0, '#e8cc7a', '#b85a4a', 'Shade, on the go.'],
  [6, 'daisy-crown', 'Daisy Crown', 0, 1, '#fff6d8', '#6fae4a', 'You are the king of this hill.', { shape: 'flower', bonus: { luk: 2 } }],
  [14, 'leather-cap', 'Leather Cap', 2, 1, '#8a5a34', '#c8925a', 'Keeps ideas in and rain out.'],
  [22, 'hop-ears', 'Cloverhop Ears', 1, 1, '#f0e6d8', '#e8a8b0', 'Nobody will take you seriously. That is your advantage.', { bonus: { agi: 1, luk: 2 } }],
  [28, 'iron-helm', 'Iron Helm', 4, 1, '#a8b0b8', '#6a727a', 'Everything you say in it sounds important.', { shape: 'helm', jobs: FIGHTERS }],
  [30, 'star-hat', 'Crooked Star Hat', 2, 1, '#4a3f8a', '#f6e08a', 'The crook is where the magic settles.', { mdef: 4, jobs: CASTERS, bonus: { int: 1 } }],
  [32, 'feathered-cap', 'Feathered Cap', 2, 1, '#5a8a4a', '#e85a4a', 'Tilt to taste.', { jobs: SCOUTS, bonus: { dex: 1 } }],
  [50, 'dew-circlet', 'Dew Circlet', 2, 1, '#a8d8e8', '#f0f8ff', 'Cool on the brow, clear in the mind.', { mdef: 6, bonus: { int: 2, sp: 50 } }],
  [58, 'horned-helm', 'Horned Helm', 6, 1, '#8a7a6a', '#f0e6d0', 'Osric says it looks better on him.', { shape: 'helm', jobs: FIGHTERS, bonus: { str: 2 } }],
  [70, 'owl-mask', 'Owl Mask', 3, 1, '#a58a6a', '#f8f0d8', 'See everything. Say nothing.', { bonus: { hit: 12, dex: 2 } }],
  [88, 'ember-crown', 'Crown of Embers', 6, 1, '#f0a03a', '#c8382a', 'It chose you. It is not sorry.', { mdef: 8, bonus: { str: 2, agi: 2, vit: 2, int: 2, dex: 2, luk: 2 } }],
]);
wear('ring', 'ring', 5, 0.9, [
  [1, 'copper-ring', 'Copper Ring', 0, 0, '#c8784a', '#e8b088', 'Turns your finger green, for luck.', { bonus: { luk: 1 } }],
  [24, 'ring-of-might', 'Ox Ring', 0, 1, '#b84a3a', '#f0c05a', 'Jars open for you now.', { bonus: { str: 2 } }],
  [24, 'ring-of-grace', 'Heron Ring', 0, 1, '#5fb88a', '#e8f0d8', 'You stop knocking things over.', { bonus: { agi: 2 } }],
  [24, 'ring-of-heart', 'Badger Ring', 0, 1, '#8a6a4a', '#f0e0c0', 'You could sleep in a ditch and thank it.', { bonus: { vit: 2 } }],
  [24, 'ring-of-wit', 'Raven Ring', 0, 1, '#4a5ab0', '#c8d0f8', 'You know the ends of other people\'s sentences.', { bonus: { int: 2 } }],
  [24, 'ring-of-eye', 'Kestrel Ring', 0, 1, '#c8a03a', '#fff0b8', 'Far things feel near.', { bonus: { dex: 2 } }],
  [66, 'sunstone-ring', 'Sunstone Ring', 0, 1, '#f0a03a', '#fff0a8', 'Warm on cold mornings.', { bonus: { str: 3, dex: 3, atkPct: 3 } }],
  [66, 'moonstone-ring', 'Moonstone Ring', 0, 1, '#b8c8f0', '#ffffff', 'Pulls gently toward the tide.', { bonus: { int: 4, spPct: 6, matkPct: 3 } }],
]);
wear('charm', 'charm', 5, 0.9, [
  [8, 'clover-charm', 'Clover Charm', 0, 1, '#6fae4a', '#e8f0b8', 'Four leaves and a knot.', { bonus: { luk: 3 } }],
  [26, 'fang-necklace', 'Fang Necklace', 0, 1, '#f2ead6', '#7a5230', 'Every tooth has a story, most of them short.', { bonus: { crit: 5, atkPct: 2 } }],
  [28, 'tide-pearl', 'Tide Pearl', 0, 1, '#e0eef0', '#6fb8c8', 'Hold it to your ear. It is breathing.', { bonus: { sp: 40, resist: { water: 10 } } }],
  [36, 'prayer-beads', 'Prayer Beads', 0, 1, '#d8c08a', '#8a4a34', 'Forty-nine beads, one worn smooth.', { mdef: 4, bonus: { int: 1, vsRace: { undead: 8 } } }],
  [54, 'bell-charm', 'Toneless Bell', 0, 1, '#8a8aa8', '#e8e4f8', 'It rings for you alone, just before trouble.', { bonus: { flee: 8, luk: 3 } }],
  [76, 'spark-charm', 'Caged Spark', 0, 1, '#f0e04c', '#6fc3e8', 'It would very much like to be let out.', { bonus: { aspd: 6, resist: { wind: 20 } } }],
  [90, 'hearth-pendant', 'Hearth Pendant', 0, 1, '#f08a3a', '#fff0c0', 'A coal from the town\'s own fire, and it has never gone out.', { mdef: 6, bonus: { hpPct: 10, spPct: 10, resist: { shadow: 15, undead: 15 } } }],
]);

/* ---------- Cards: one per monster, named after it. Each goes in one kind of gear. ---------- */

const CARDS = { // monster: [price, fits, what it says, bonus]
  dewblob: [400, 'armour', 'Luck +2, health +40.', { luk: 2, hp: 40 }],
  cloverhop: [500, 'shoes', 'Agility +1, flee +4.', { agi: 1, flee: 4 }],
  leafnib: [500, 'armour', 'Vitality +1, health +100.', { vit: 1, hp: 100 }],
  puffcap: [700, 'weapon', '4% to poison on hit, luck +1.', { luk: 1, effectOnHit: { id: 'poison', percent: 4 } }],
  buzzlet: [800, 'weapon', 'Attack speed +3%.', { aspd: 3 }],
  thistletusk: [1000, 'weapon', 'Attack against beasts +15%.', { vsRace: { beast: 15 } }],
  barkling: [1400, 'armour', 'Health +80, earth resistance 20%.', { hp: 80, resist: { earth: 20 } }],
  brasswing: [1600, 'shield', 'Vitality +1, poison resistance 20%.', { vit: 1, resist: { poison: 20 } }],
  briarwolf: [2200, 'weapon', 'Critical +9.', { crit: 9 }],
  hushowl: [2000, 'head', 'Hit +10, dexterity +1.', { hit: 10, dex: 1 }],
  silkstalker: [2600, 'weapon', '6% to slow on hit, hit +5.', { hit: 5, effectOnHit: { id: 'slow', percent: 6 } }],
  'old-mossback': [30000, 'armour', 'Health +12%, vitality +3.', { hpPct: 12, vit: 3 }],
  'soot-bat': [1500, 'head', '5% to blind on hit, agility +1.', { agi: 1, effectOnHit: { id: 'blind', percent: 5 } }],
  pebblet: [1700, 'shoes', 'Health +5%.', { hpPct: 5 }],
  glowgrub: [1800, 'charm', 'Spirit +40, intellect +1.', { sp: 40, int: 1 }],
  rustjaw: [2600, 'weapon', 'Attack against the formless +20%.', { vsRace: { formless: 20 } }],
  pickbone: [2800, 'weapon', 'Strength +2, attack +2%.', { str: 2, atkPct: 2 }],
  gravelmaw: [30000, 'weapon', 'Attack +8%, 6% to stun on hit.', { atkPct: 8, effectOnHit: { id: 'stun', percent: 6 } }],
  tidepincer: [3000, 'shield', 'Water resistance 25%.', { resist: { water: 25 } }],
  brinegull: [3200, 'cloak', 'Flee +10.', { flee: 10 }],
  skipfin: [3200, 'shoes', 'Move 6% faster, agility +1.', { speed: 6, agi: 1 }],
  jellybell: [3800, 'head', 'Spirit +8%.', { spPct: 8 }],
  'kelp-viper': [4200, 'weapon', 'Attack against fire +20%.', { vsElement: { fire: 20 } }],
  cactling: [4400, 'armour', 'Vitality +3, health +150.', { vit: 3, hp: 150 }],
  glasstail: [5200, 'weapon', 'Attack against earth +20%.', { vsElement: { earth: 20 } }],
  dustjackal: [5600, 'ring', 'Strength +2, critical +4.', { str: 2, crit: 4 }],
  sunscale: [6000, 'cloak', 'Fire resistance 30%.', { resist: { fire: 30 } }],
  burrowmaw: [7000, 'weapon', 'Attack against large foes +15%.', { vsSize: { large: 15 } }],
  rattlebones: [6800, 'weapon', 'Attack against the undead +20%.', { vsRace: { undead: 20 } }],
  'candle-wisp': [7600, 'cloak', 'Flee +8, ghost resistance 25%.', { flee: 8, resist: { ghost: 25 } }],
  'tomb-eye': [8000, 'head', 'Critical +6, hit +10.', { crit: 6, hit: 10 }],
  hollowplate: [9000, 'shield', 'Health +4%, neutral resistance 15%.', { hpPct: 4, resist: { neutral: 15 } }],
  knellmourn: [90000, 'armour', 'Magic attack +10%, shadow and ghost resistance 30%.', { matkPct: 10, resist: { shadow: 30, ghost: 30 } }],
  bogbelcher: [9500, 'shoes', 'Health +300, poison resistance 15%.', { hp: 300, resist: { poison: 15 } }],
  gloomcap: [10000, 'weapon', '7% to put to sleep on hit, intellect +2.', { int: 2, effectOnHit: { id: 'sleep', percent: 7 } }],
  mirejaw: [10500, 'weapon', 'Attack against medium foes +15%.', { vsSize: { medium: 15 } }],
  snarevine: [11000, 'ring', 'Dexterity +3.', { dex: 3 }],
  drownwood: [12000, 'armour', 'Water and earth resistance 25%.', { resist: { water: 25, earth: 25 } }],
  mantlehare: [12500, 'shoes', 'Agility +3, luck +3.', { agi: 3, luk: 3 }],
  rimefang: [14000, 'weapon', 'Attack against water +20%, 4% to freeze on hit.', { vsElement: { water: 20 }, effectOnHit: { id: 'freeze', percent: 4 } }],
  shagback: [15000, 'armour', 'Health +8%.', { hpPct: 8 }],
  shardling: [16000, 'charm', 'Magic attack +4%, intellect +2.', { matkPct: 4, int: 2 }],
  rimewing: [200000, 'weapon', 'Attack +12%, attack against dragons +25%.', { atkPct: 12, vsRace: { dragon: 25 } }],
  'sentry-stone': [18000, 'shield', 'Vitality +3, neutral resistance 20%.', { vit: 3, resist: { neutral: 20 } }],
  'glyph-hawk': [20000, 'weapon', 'Attack against shadow +25%, dexterity +2.', { vsElement: { shadow: 25 }, dex: 2 }],
  'storm-core': [21000, 'charm', 'Attack speed +6%.', { aspd: 6 }],
  'ivory-prowler': [23000, 'ring', 'Critical +10, agility +2.', { crit: 10, agi: 2 }],
  emberling: [24000, 'cloak', 'Fire resistance 30%, magic attack +3%.', { resist: { fire: 30 }, matkPct: 3 }],
  ashplate: [26000, 'weapon', 'Attack +5%, attack against demons +15%.', { atkPct: 5, vsRace: { demon: 15 } }],
  nightscale: [30000, 'head', 'Resist everything but holy by 8%.', { resist: { neutral: 8, water: 8, earth: 8, fire: 8, wind: 8, poison: 8, shadow: 8, ghost: 8, undead: 8 } }],
  gravewing: [30000, 'weapon', 'Attack speed +5%, 8% to bleed on hit.', { aspd: 5, effectOnHit: { id: 'bleed', percent: 8 } }],
  vhorrak: [500000, 'weapon', 'Attack and magic attack +15%, every stat +3.', { atkPct: 15, matkPct: 15, str: 3, agi: 3, vit: 3, int: 3, dex: 3, luk: 3 }],
};
for (const [mob, [price, fits, text, bonus]] of Object.entries(CARDS)) {
  const name = mob.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  add('card', `${mob}-card`, `${name} Card`, price, 1, 'card', price >= 30000 ? '#f0c95a' : '#e8dcc6', '#7a5ab0', text, { fits, bonus });
}

/* ---------- Furniture: `quality` makes rest, fun and meals better ---------- */

const furnish = (id, name, price, object, w, h, quality, shape, colour, colour2, text) =>
  add('furniture', id, name, price, 0, shape, colour, colour2, text, { object, w, h, quality });
furnish('bed-straw', 'Straw Bed', 200, 'bed', 2, 2, 1, 'bed', '#d8b86a', '#a87a4a', 'Rustles when you dream.');
furnish('bed-oak', 'Oak Bed', 2400, 'bed', 2, 2, 2, 'bed', '#8a5a34', '#5a8ab0', 'Room for two, if they like each other.');
furnish('bed-canopy', 'Canopy Bed', 16000, 'bed', 2, 2, 3, 'bed', '#7a3a5a', '#f0d8a0', 'Mornings have to ask permission.');
furnish('stove-iron', 'Iron Stove', 900, 'stove', 1, 1, 1, 'stove', '#4a4a50', '#e8783a', 'Two moods: off and volcano.');
furnish('stove-tile', 'Tiled Range', 6500, 'stove', 2, 1, 3, 'stove', '#4a8aa8', '#f4ead0', 'Osric wept when he saw it.');
furnish('counter-kitchen', 'Kitchen Counter', 500, 'counter', 1, 1, 1, 'table', '#b8885a', '#e8dcc0', 'Where bread becomes crumbs.');
furnish('table-pine', 'Pine Table', 350, 'table', 2, 1, 1, 'table', '#d0a060', '#8a6038', 'Wobbles on one leg, any leg.');
furnish('table-round', 'Round Table', 2200, 'table', 2, 2, 2, 'table', '#8a5a34', '#c8925a', 'Nobody gets to sit at the head.');
furnish('chair-pine', 'Pine Chair', 120, 'chair', 1, 1, 1, 'chair', '#d0a060', '#8a6038', 'It is a chair. It knows that.');
furnish('chair-velvet', 'Velvet Armchair', 1900, 'chair', 1, 1, 3, 'chair', '#a83a4a', '#f0c86a', 'Sit once and the evening is gone.');
furnish('bench-garden', 'Garden Bench', 700, 'bench', 2, 1, 2, 'chair', '#7a9a6a', '#5a4030', 'Built for two and a sunset.');
furnish('shelf-wall', 'Little Shelf', 260, 'shelf', 1, 1, 1, 'wood', '#b8885a', '#e85a4a', 'For small things that matter.');
furnish('bookcase-oak', 'Oak Bookcase', 1800, 'bookcase', 2, 1, 2, 'book', '#6a4428', '#c8483a', 'Arranged by colour. Odette must never know.');
furnish('desk-writing', 'Writing Desk', 1500, 'desk', 2, 1, 2, 'table', '#7a5230', '#f0e6c8', 'One drawer is locked. It came that way.');
furnish('bath-tin', 'Tin Tub', 400, 'bath', 2, 1, 1, 'bath', '#a8b0b8', '#8fd0e8', 'Knees or shoulders. Choose.');
furnish('bath-claw', 'Clawfoot Bath', 5200, 'bath', 2, 1, 3, 'bath', '#f8f4ec', '#c8a03a', 'It has feet. It has never left.');
furnish('toilet-simple', 'Simple Toilet', 300, 'toilet', 1, 1, 1, 'bath', '#f0ece0', '#9a6a3e', 'The true seat of power.');
furnish('mirror-standing', 'Standing Mirror', 1100, 'mirror', 1, 1, 2, 'shieldglow', '#c8e0f0', '#c8a03a', 'Practise the speech here first.');
furnish('wardrobe-pine', 'Pine Wardrobe', 1200, 'wardrobe', 2, 1, 2, 'wood', '#b8804a', '#f0dcb0', 'No other worlds in it. Tobias checked.');
furnish('chest-travel', 'Travel Chest', 800, 'chest', 1, 1, 1, 'wood', '#8a5a34', '#c8a03a', 'Everything you own, and room for the rest.');
furnish('lute-stand', 'Lute and Stand', 1600, 'instrument', 1, 1, 2, 'instrument', '#c8883a', '#5e3a22', 'The neighbours are being very kind.');
furnish('easel-studio', 'Studio Easel', 1300, 'easel', 1, 1, 2, 'wood', '#d0a060', '#5a8ae0', 'The blank page is winning.');
furnish('fireplace-stone', 'Stone Fireplace', 7500, 'fireplace', 2, 1, 3, 'flame', '#8a8478', '#f08a3a', 'The best seat in any house faces this way.');
furnish('lamp-brass', 'Brass Lamp', 380, 'lamp', 1, 1, 1, 'lamp', '#d0a040', '#fff0b0', 'No wishes. Good reading light.');
furnish('lamp-paper', 'Paper Lantern', 620, 'lamp', 1, 1, 2, 'lamp', '#f2d8b0', '#e85a4a', 'Makes any room look forgiven.');
furnish('rug-woven', 'Woven Rug', 450, 'rug', 3, 2, 1, 'rug', '#a84a4a', '#f0d8a0', 'Hides a stain. You will never find out which.');
furnish('rug-tide', 'Tidewoven Rug', 3400, 'rug', 4, 3, 3, 'rug', '#3f7a9a', '#d8f0e8', 'Nerissa\'s aunts wove it between two moons.');
furnish('plant-fern', 'Potted Fern', 220, 'plant', 1, 1, 1, 'plant', '#5a9a4a', '#b8683a', 'Thrives on neglect and compliments.');
furnish('plant-lemon', 'Lemon Tree', 1400, 'plant', 1, 1, 2, 'plant', '#4a8a4a', '#f2d83c', 'One lemon a year. It is a very good lemon.');
furnish('dummy-straw', 'Straw Dummy', 900, 'dummy', 1, 1, 1, 'fist', '#d8b86a', '#a84a3a', 'Never hits back, never complains.');
furnish('cauldron-copper', 'Copper Cauldron', 2600, 'cauldron', 1, 1, 2, 'potion', '#c8784a', '#7fc86a', 'Stir clockwise unless you are in a hurry.');
furnish('anvil-small', 'Small Anvil', 2600, 'anvil', 1, 1, 2, 'ore', '#5a6068', '#a8b0b8', 'The one thing in the house nobody will steal.');
furnish('statue-hop', 'Marble Cloverhop', 4200, 'statue', 1, 1, 3, 'gift', '#f0ece4', '#c8c0b0', 'Noble. Alert. Slightly nibbled.');

/* ---------- Shops ---------- */

export const SHOPS = {
  smithy: { name: 'Tamsin\'s Forge', keeper: 'tamsin', sells: ['practice-sword', 'militia-sword', 'river-blade', 'steel-longblade', 'barn-beam', 'field-cleaver', 'gravedigger', 'boar-pole', 'guard-spear', 'kindling-hatchet', 'logger-axe', 'miner-crescent',
    'paring-knife', 'fox-dirk', 'cloth-wraps', 'brass-knuckles', 'bramble-claws', 'alley-katar', 'barrel-lid', 'round-shield', 'tower-shield', 'padded-coat', 'leather-vest', 'chainmail', 'plate-armour', 'iron-helm', 'iron-greaves',
    'ore-rough', 'ore-fine', 'iron-lump', 'coal', 'anvil-small', 'fine-whetstone', 'star-iron', 'silver-sword'] },
  store: { name: 'Sabine\'s Sundries', keeper: 'sabine', sells: ['tonic-red', 'tonic-amber', 'tonic-gold', 'antidote', 'eye-drops', 'throat-syrup', 'bandage', 'warp-feather', 'empty-bottle', 'ration', 'coffee',
    'cotton-shirt', 'travel-cloak', 'wool-mantle', 'rope-sandals', 'leather-boots', 'straw-hat', 'leather-cap', 'copper-ring', 'soup-ladle', 'driftwood-staff', 'willow-bow', 'cracked-lute', 'arrow',
    'chocolate-box', 'red-rose', 'silver-comb', 'ruby-brooch', 'pearl-necklace', 'joke-book', 'wool-scarf', 'black-tea', 'aged-brandy', 'almond-cake', 'promise-ring', 'spice', 'salt'] },
  tavern: { name: 'The Kettle and Crown', keeper: 'mira', sells: ['bread', 'grilled-fish', 'meadow-soup', 'mushroom-skillet', 'omelette', 'honey-cake', 'boar-roast', 'fisher-stew', 'herb-tea', 'coffee', 'ale', 'plum-wine', 'honey-candy', 'honey-mead', 'aged-brandy', 'pepper-stew', 'smoked-ham', 'copper-pan', 'tavern-lute'] },
  chapel: { name: 'Chapel Alms Table', keeper: 'elsbeth', sells: ['holy-water', 'bandage', 'panacea', 'tonic-white', 'chapel-mace', 'bell-hammer', 'hymnal', 'prayer-beads', 'warding-slate', 'arrow-silver', 'white-lily', 'illuminated-psalter'] },
  farm: { name: 'Juniper\'s Cart', keeper: 'juniper', sells: ['turnip-seed', 'carrot-seed', 'potato-seed', 'tomato-seed', 'strawberry-seed', 'pumpkin-seed', 'moonbell-seed', 'red-herb-seed', 'flour', 'egg', 'milk', 'apple', 'turnip', 'carrot', 'sun-peach', 'daisy-posy', 'white-lily'] },
  carpenter: { name: 'Tobias, Fine Joinery', keeper: 'tobias', sells: Object.values(ITEMS).filter(item => item.kind === 'furniture' && item.id !== 'rug-tide' && item.id !== 'anvil-small').map(item => item.id).concat('carved-wolf', 'fine-chisel') },
  hunter: { name: 'Wren\'s Quiver', keeper: 'wren', sells: ['willow-bow', 'hunter-bow', 'horn-bow', 'gull-bow', 'arrow', 'arrow-iron', 'arrow-star', 'arrow-fire', 'arrow-frost', 'arrow-gale', 'arrow-stone', 'forest-jerkin', 'feathered-cap', 'raw-meat', 'venison-roast', 'hawk-feather', 'boar-tusk-trophy', 'carved-wolf'] },
  library: { name: 'Odette\'s Second Copies', keeper: 'odette', sells: ['school-primer', 'bestiary', 'apprentice-staff', 'frostknot-staff', 'student-robe', 'star-hat', 'poem-book', 'old-tome', 'star-map', 'antique-map', 'forbidden-tome', 'joke-book', 'tonic-azure'] },
  bathhouse: { name: 'Coralie\'s Counter', keeper: 'coralie', sells: ['rose-soap', 'rose-oil', 'perfume', 'silver-comb', 'herb-tea', 'plum-wine', 'panacea'] },
  fishmonger: { name: 'Bram\'s Barrel', keeper: 'bram', sells: ['fish-minnow', 'fish-perch', 'fish-carp', 'fish-mackerel', 'crab-meat', 'sea-glass', 'fine-fishing-rod', 'reef-trident', 'salt'] },
  glade: { name: 'Gifts of Fernhollow', keeper: 'sylvaine', sells: ['green-herb', 'blue-herb', 'red-herb', 'forest-mushroom', 'moonbell', 'tonic-azure', 'swift-shoes', 'gale-cape', 'reed-harp', 'clover-charm', 'fox-mask', 'silver-flute', 'music-box'] },
  cove: { name: 'Things the Sea Kept', keeper: 'nerissa', sells: ['pearl-earrings', 'black-pearl', 'sea-shell-comb', 'sea-glass', 'tide-pearl', 'rug-tide', 'shell-lyre', 'tonic-azure', 'tonic-amber', 'crab-bisque'] },
  oasis: { name: 'Pell\'s Perfectly Legal Goods', keeper: 'pell', sells: ['tonic-gold', 'tonic-white', 'warp-feather', 'draught-haste', 'draught-might', 'arrow-fire', 'arrow-venom', 'arrow-dusk', 'gutter-kiss', 'stinger-katar', 'ring-of-might', 'ring-of-grace', 'ring-of-heart', 'ring-of-wit', 'ring-of-eye',
    'spice', 'oasis-date', 'spiced-skewers', 'spice-box', 'saffron', 'desert-silk', 'gold-bracelet', 'brass-lamp', 'odd-skull'] },
  witch: { name: 'Morwen\'s Back Shelf', keeper: 'morwen', sells: ['tonic-white', 'tonic-indigo', 'panacea', 'draught-haste', 'draught-might', 'draught-clarity', 'draught-stone', 'star-dust', 'blue-herb', 'green-herb', 'owl-staff', 'moonsilk-robe', 'odd-skull', 'ghost-orchid', 'cauldron-copper'] },
  lodge: { name: 'The Lodge Pantry', keeper: 'freydis', sells: ['char-supper', 'frost-sorbet', 'snowberry', 'raw-meat', 'plum-wine', 'plum-blossom', 'snow-globe', 'storm-glass', 'smoked-ham', 'tonic-white', 'tonic-indigo', 'warp-feather', 'lodge-furs', 'snow-boots', 'wool-scarf', 'arrow-star', 'arrow-silver'] },
};
for (const [id, shop] of Object.entries(SHOPS)) SHOPS[id] = { id, ...shop };
