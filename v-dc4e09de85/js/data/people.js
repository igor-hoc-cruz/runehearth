/**
 * Who lives in the world: TRAITS (what a character is like, with the numbers it changes) and PEOPLE (the 28 neighbours).
 * Everyone here is a grown adult. Long-lived peoples count their age in more years, and are grown women and men all the same.
 */

/**
 * What a trait changes. The player and the townspeople use the same table:
 *   needs   how fast a need drops (player)            learn  how fast a life skill grows (player)
 *   cheer   constant push on mood                     gives  acceptance when the player with it tries something
 *   takes   acceptance when a person with it is asked bond   how fast friendship and love grow, on either side
 *   jealous how hard they take a rival                heals  how fast they get over a hurt
 *   bonus   combat bonus (player)                     wants  wishes he has more often
 */
const T = (id, name, opposite, text, numbers) => [id, { id, name, opposite, text, ...numbers }];

export const TRAITS = Object.fromEntries([
  T('cheerful', 'Cheerful', 'gloomy', 'Always a little happier than the day deserves.', { cheer: 8, gives: { funny: 6 }, takes: { funny: 8, friendly: 5 }, heals: 1.4 }),
  T('gloomy', 'Gloomy', 'cheerful', 'Sees the rain coming. Listens well, though, and grows close through serious talk.', { cheer: -6, gives: { funny: -5, deep: 10 }, takes: { funny: -8, deep: 10 }, heals: 0.7 }),
  T('outgoing', 'Outgoing', 'shy', 'Loves company. Lonely sooner, and good at breaking the ice.', { needs: { social: 1.25 }, gives: { friendly: 8 }, takes: { friendly: 8 }, learn: { charisma: 1.2 } }),
  T('shy', 'Shy', 'outgoing', 'Happy alone for longer. New people take patience.', { needs: { social: 0.7 }, gives: { friendly: -4, romantic: -4 }, takes: { friendly: -3, romantic: -6, deep: 6 } }),
  T('romantic', 'Romantic', 'guarded', 'Believes in candlelight. Love grows faster.', { gives: { romantic: 8 }, takes: { romantic: 10 }, bond: { love: 1.25 }, jealous: 1.15, wants: ['flirt', 'date', 'kiss'] }),
  T('guarded', 'Guarded', 'romantic', 'Slow to trust with the heart, and worth it.', { gives: { romantic: -5 }, takes: { romantic: -8, touch: -8 }, bond: { love: 0.9 } }),
  T('jealous', 'Jealous', 'easygoing', 'Notices who smiles at whom.', { jealous: 1.7, heals: 0.8, gives: { mean: 5 } }),
  T('easygoing', 'Easygoing', 'jealous', 'Little sticks to them for long.', { jealous: 0.35, heals: 1.6, cheer: 3, takes: { mean: 6 } }),
  T('witty', 'Witty', 'serious', 'A good joke lands better, coming or going.', { gives: { funny: 14 }, takes: { funny: 12 }, wants: ['joke'] }),
  T('serious', 'Serious', 'witty', 'Jokes fall flat, honest talk does not. Studies faster.', { gives: { funny: -10, deep: 8 }, takes: { funny: -12, deep: 10 }, learn: { alchemy: 1.15, smithing: 1.15 } }),
  T('brave', 'Brave', 'cautious', 'Hits a little harder and likes those who do.', { bonus: { atkPct: 2 }, takes: { bold: 10 }, wants: ['kill'] }),
  T('cautious', 'Cautious', 'brave', 'Keeps an eye on the exits. Harder to hit.', { bonus: { flee: 4 }, takes: { bold: -8 } }),
  T('kind', 'Kind', 'grumpy', 'Friendship grows faster and hard words land softly.', { gives: { friendly: 6, mean: -10 }, takes: { sorry: 15 }, bond: { friend: 1.15 }, heals: 1.3 }),
  T('grumpy', 'Grumpy', 'kind', 'Barks more than bites. Insults come easily.', { cheer: -4, gives: { mean: 12, friendly: -4 }, takes: { friendly: -6, sorry: -8 }, bond: { friend: 0.9 } }),
  T('loyal', 'Loyal', 'free-spirit', 'Friendships fade slower. Betrayal hurts more.', { bond: { friend: 1.1 }, jealous: 1.2, fades: 0.5 }),
  T('free-spirit', 'Free spirit', 'loyal', 'Comes and goes like weather. Rarely jealous.', { jealous: 0.5, takes: { bold: 8 }, fades: 1.3, needs: { fun: 1.15 } }),
  T('hardworking', 'Hard-working', 'lazy', 'Work goes better and tires less.', { work: 1.25, needs: { energy: 0.92 }, wants: ['work'] }),
  T('lazy', 'Lazy', 'hardworking', 'Loves a nap. Naps love them back: more rest from sleep.', { work: 0.8, rest: 1.25, needs: { fun: 0.9 }, wants: ['nap'] }),
  T('neat', 'Neat', 'messy', 'Stays clean longer and minds when others do not.', { needs: { hygiene: 0.7 }, dirt: 1.8 }),
  T('messy', 'Messy', 'neat', 'Never bothered by a little dirt.', { needs: { hygiene: 1.2 }, dirt: 0 }),
  T('bookworm', 'Bookworm', null, 'Books give more fun and teach faster.', { learn: { alchemy: 1.25, cooking: 1.1 }, read: 1.6, wants: ['read'] }),
  T('foodie', 'Food lover', null, 'A good meal makes the day. Cooking comes easily.', { learn: { cooking: 1.3 }, needs: { hunger: 1.1 }, meal: 1.8, wants: ['cook', 'eat'] }),
  T('night-owl', 'Night owl', 'early-bird', 'Best after sunset, slow before noon.', { hours: { from: 20, to: 4, value: 8 } }),
  T('early-bird', 'Early bird', 'night-owl', 'Best before noon.', { hours: { from: 5, to: 11, value: 8 } }),
  T('outdoorsy', 'Outdoorsy', 'homebody', 'Happier under the open sky.', { outside: 6, indoors: -2, learn: { gardening: 1.1, fishing: 1.1 } }),
  T('homebody', 'Homebody', 'outdoorsy', 'Happier with a roof and a kettle.', { outside: -2, indoors: 6, learn: { handiness: 1.15 } }),
  T('musical', 'Musical', null, 'Learns tunes faster and plays them better.', { learn: { music: 1.4 }, wants: ['play'] }),
  T('green-thumb', 'Green thumb', null, 'Plants behave for them.', { learn: { gardening: 1.4 }, wants: ['harvest'] }),
  T('angler', 'Angler', null, 'Patient with water and lucky with fish.', { learn: { fishing: 1.4 }, wants: ['fish'] }),
  T('handy', 'Handy', null, 'Good with wood, nails and hot iron.', { learn: { handiness: 1.4, smithing: 1.2 }, wants: ['craft'] }),
  T('ambitious', 'Ambitious', 'humble', 'Climbs faster at work. Restless without a goal.', { work: 1.2, needs: { fun: 1.1 }, wants: ['work', 'level'] }),
  T('humble', 'Humble', 'ambitious', 'Small things are enough.', { cheer: 4, gives: { friendly: 4 }, takes: { praise: -4, bold: -4 } }),
  T('frugal', 'Frugal', 'generous', 'A tight purse. Earns a little more from every shift.', { pay: 1.12, takes: { gift: 4 } }),
  T('generous', 'Generous', 'frugal', 'Gifts mean more from their hands, and in them.', { gives: { gift: 1.25 }, bond: { friend: 1.05 }, wants: ['gift'] }),
  T('proud', 'Proud', null, 'Praise works. Mockery does not.', { takes: { praise: 12, mean: -10, sorry: -6 }, heals: 0.85 }),
  T('hot-headed', 'Hot-headed', 'patient', 'Quick to flare, quick to swing.', { bonus: { atkPct: 1, crit: 2 }, takes: { mean: -10, bold: 6 }, gives: { mean: 8 }, jealous: 1.25 }),
  T('patient', 'Patient', 'hot-headed', 'Slow to anger, and does not mind hearing it twice.', { stale: 0.6, heals: 1.3, learn: { fishing: 1.15, gardening: 1.1 } }),
  T('curious', 'Curious', null, 'Asks questions, finds things out.', { learn: { alchemy: 1.15 }, takes: { deep: 8, friendly: 4 }, wants: ['map', 'read'] }),
  T('devout', 'Devout', null, 'Prayer comforts them longer.', { pray: 1.8, takes: { bold: -4 }, wants: ['pray'] }),
  T('flirty', 'Flirty', null, 'Enjoys the game of it.', { gives: { romantic: 10 }, takes: { romantic: 12, bold: 6 }, wants: ['flirt'] }),
  T('competitive', 'Competitive', null, 'Everything is a contest, preferably won.', { bonus: { hit: 4 }, takes: { bold: 8 }, wants: ['kill', 'level'] }),
  T('honest', 'Honest', 'sly', 'Plain speech. Smells a lie.', { gives: { deep: 6, lie: -20 }, takes: { deep: 6, lie: -20 }, bond: { friend: 1.05 } }),
  T('sly', 'Sly', 'honest', 'Knows how to bend the truth, and when it bends.', { gives: { lie: 20 }, takes: { funny: 5, lie: -8 } }),
  T('animal-friend', 'Animal friend', null, 'Beasts and birds like them.', { bonus: { vsRace: { beast: 3 } }, outside: 3 }),
]);

/* ---------- Building people ---------- */

/** Schedules are written as 'hour place act, ...' and always start at 0. The last entry before the current hour counts. */
const plan = text => text.split(',').map(part => {
  const [from, place, act] = part.trim().split(' ');
  return { from: Number(from), place, act };
});

/** How each class spends its stat points, as shares. */
const BUILDS = {
  novice: { str: 2, vit: 2, dex: 2, agi: 1 }, merchant: { str: 3, vit: 3, dex: 2, luk: 1 }, swordsman: { str: 4, vit: 3, dex: 2, agi: 1 },
  knight: { str: 5, vit: 3, dex: 2, agi: 2 }, crusader: { str: 3, vit: 5, dex: 2, int: 1 }, mage: { int: 5, dex: 3, vit: 1 }, wizard: { int: 5, dex: 4, vit: 1 },
  sage: { int: 5, dex: 3, vit: 2 }, archer: { dex: 5, agi: 4, luk: 1 }, hunter: { dex: 5, agi: 4, luk: 2 }, bard: { dex: 4, int: 3, agi: 2, vit: 1 },
  acolyte: { int: 4, vit: 3, dex: 2 }, priest: { int: 5, dex: 3, vit: 3 }, monk: { str: 4, agi: 3, dex: 2, vit: 2 }, thief: { agi: 4, str: 3, dex: 2 },
  assassin: { agi: 4, str: 4, luk: 2, dex: 2 }, rogue: { agi: 4, dex: 3, str: 3 }, blacksmith: { str: 4, dex: 3, vit: 3, agi: 1 }, alchemist: { int: 3, dex: 3, str: 2, vit: 2 },
};

/** Spends exactly what a player of that level would have, with the old rising prices, so companions are never cheats. */
function build(job, lv) {
  const stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  const shares = Object.entries(BUILDS[job]);
  let points = 48;
  for (let l = 1; l < lv; l++) points += Math.floor(l / 5) + 3;
  for (;;) {
    const [stat] = shares.reduce((a, b) => (stats[b[0]] / b[1] < stats[a[0]] / a[1] ? b : a));
    const cost = Math.floor((stats[stat] - 1) / 10) + 2;
    if (cost > points || stats[stat] >= 99) return stats;
    points -= cost;
    stats[stat]++;
  }
}

const look = (skin, hair, hairStyle, eyes, outfit, colour, colour2, height, ...extras) => ({ skin, hair, hairStyle, eyes, outfit, colour, colour2, extras, height });
const person = (id, facts) => [id, { id, species: 'human', joins: false, friends: [], ...facts, stats: build(facts.job, facts.lv) }];

/**
 * Beyond the contract: `friends` are ties the game starts with, and people from outside have `visit`:
 * on days where day % every === on they follow that schedule and spend the day in town.
 */
export const PEOPLE = Object.fromEntries([
  /* ----- The women of Hollowmere ----- */
  person('mira', {
    name: 'Mira', female: true, age: 31, role: 'Innkeeper', job: 'merchant', lv: 14,
    look: look('#f0c8a0', '#a3522c', 'braid', '#5a7a3a', 'innkeeper', '#8c3b2e', '#f1e3c4', 1.0),
    traits: ['outgoing', 'kind', 'witty', 'hardworking'], likes: ['drink', 'warm', 'funny', 'flower'], loves: ['plum-wine', 'music-box'], hates: ['trophy', 'weapon'],
    friends: ['osric', 'corvin', 'coralie'],
    bio: 'She bought the Kettle and Crown with a loan, a grin and one good recipe. The loan is paid. Knows every name in town and most of the debts.',
    home: 'house1',
    schedule: plan('0 house1 sleep, 7 tavern-kitchen cook, 9 market-stall1 shop, 11 tavern-bar work, 15 square-bench1 relax, 17 tavern-bar work, 23.5 house1 sleep'),
    weekend: plan('0 tavern-bar work, 1 house1 sleep, 9 bath-pool1 bathe, 11 square-fountain chat, 13 park-bench1 relax, 16 tavern-bar work'),
  }),
  person('elsbeth', {
    name: 'Elsbeth', female: true, age: 29, role: 'Priest of the chapel', job: 'priest', lv: 45, joins: true,
    look: look('#f6d9c0', '#e8d28a', 'long', '#4a78b0', 'priest', '#f4f0e6', '#c9a227', 0.98, 'circlet'),
    traits: ['devout', 'kind', 'patient', 'romantic'], likes: ['flower', 'book', 'sweet', 'handmade'], loves: ['old-tome', 'honey-candy'], hates: ['spicy', 'weapon'],
    friends: ['odette', 'garrick', 'isolde'],
    bio: 'Runs the chapel and its infirmary, and has stitched up half the guild. Holds that doubt is allowed and that dancing is compulsory.',
    home: 'house2',
    schedule: plan('0 house2 sleep, 6 chapel-altar pray, 8 chapel-infirmary work, 12 square-bench2 eat, 13 chapel-altar work, 17 graveyard walk, 18.5 tavern-table1 eat, 20 chapel-pew1 read, 22 house2 sleep'),
    weekend: plan('0 house2 sleep, 7 chapel-altar pray, 11 square-fountain chat, 13 park-bench2 relax, 16 library-table1 read, 19 tavern-stage perform, 21 chapel-pew1 pray, 22.5 house2 sleep'),
  }),
  person('tamsin', {
    name: 'Tamsin', female: true, age: 30, role: 'Smith', job: 'blacksmith', lv: 44, joins: true,
    look: look('#c98f62', '#2b2024', 'ponytail', '#7a4a22', 'smith', '#5c4636', '#d9772b', 1.04),
    traits: ['hot-headed', 'honest', 'handy', 'brave'], likes: ['tool', 'fire', 'spicy', 'shiny', 'drink'], loves: ['moon-silver', 'spiced-skewers'], hates: ['flower', 'book'],
    friends: ['tobias', 'isolde', 'mira'],
    bio: 'Third smith of her line and the first who sings while she works. Judges people by how they hold a hammer and forgives almost anything except blunt knives.',
    home: 'house3',
    schedule: plan('0 house3 sleep, 6.5 square-fountain walk, 7.5 smithy-forge work, 12 smithy-counter eat, 13 smithy-forge work, 18 bath-pool2 bathe, 19.5 tavern-table2 drink, 22.5 house3 sleep'),
    weekend: plan('0 house3 sleep, 9 training-yard train, 12 market-stall2 shop, 14 smithy-counter work, 17 pond relax, 20 tavern-table2 drink, 23.5 house3 sleep'),
  }),
  person('odette', {
    name: 'Odette', female: true, age: 34, role: 'Librarian', job: 'sage', lv: 46, joins: true,
    look: look('#8d5a3a', '#1f1a1c', 'bun', '#3a2a1a', 'scholar', '#3d4f73', '#d8c7a0', 0.99, 'glasses'),
    traits: ['bookworm', 'shy', 'curious', 'neat'], likes: ['book', 'old', 'warm', 'cosy'], loves: ['star-map', 'herb-tea'], hates: ['fish', 'funny'],
    friends: ['elsbeth', 'aldous', 'lilith'],
    bio: 'The mayor\'s daughter, though she would rather be known for the catalogue. Has read every book in the library and argues with some of them in the margins.',
    home: 'house4',
    schedule: plan('0 house4 sleep, 7.5 square-bench3 read, 9 library-desk work, 13 library-table2 eat, 14 library-desk work, 18 park-bench1 read, 19.5 tavern-table3 eat, 21 house4 sleep'),
    weekend: plan('0 house4 sleep, 9 market-stall3 shop, 11 library-table1 read, 15 graveyard walk, 17 bath-pool1 bathe, 19 library-table1 read, 22 house4 sleep'),
  }),
  person('rowan', {
    name: 'Rowan', female: true, age: 26, role: 'Guild clerk', job: 'archer', lv: 18, joins: true,
    look: look('#f3cfae', '#c8551b', 'bob', '#3f8f5f', 'tunic', '#2f6b4f', '#e0b84a', 0.97),
    traits: ['ambitious', 'competitive', 'cheerful', 'messy'], likes: ['trophy', 'sweet', 'tool', 'funny'], loves: ['trophy-moss', 'honey-cake'], hates: ['old', 'herb'],
    friends: ['wren', 'hal', 'juniper'],
    bio: 'Files the quests, stamps the claims and practises her archery on the guild\'s lunch hour. Has a plan to be guild master by thirty, with colour-coded tabs.',
    home: 'house5',
    schedule: plan('0 house5 sleep, 7 guild-yard train, 8.5 guild-desk work, 12.5 market-stall2 eat, 13.5 guild-desk work, 17.5 guild-board work, 19 tavern-table1 chat, 22.5 house5 sleep'),
    weekend: plan('0 house5 sleep, 9 training-yard train, 12 square-bench1 eat, 14 pond relax, 17 guild-desk work, 19.5 tavern-table1 drink, 23.5 house5 sleep'),
  }),
  person('juniper', {
    name: 'Juniper', female: true, age: 27, role: 'Farmer', job: 'swordsman', lv: 12, joins: true,
    look: look('#d9a273', '#6b4423', 'braid', '#6a8f3a', 'farmer', '#7a8f3f', '#e9d8a6', 1.0, 'flower'),
    traits: ['green-thumb', 'early-bird', 'humble', 'outdoorsy', 'honest'], likes: ['flower', 'fruit', 'handmade', 'herb'], loves: ['strawberry', 'wool-scarf'], hates: ['jewel', 'trophy'],
    friends: ['bram', 'rowan', 'sabine'],
    bio: 'Took over the farm at twenty and doubled it. Talks to the cabbages, and will tell you frankly which of them are the better listeners.',
    home: 'house6',
    schedule: plan('0 house6 sleep, 5 farm garden, 9 market-stall1 work, 13 farm eat, 14 farm garden, 18 pond relax, 19 tavern-table4 eat, 21 house6 sleep'),
    weekend: plan('0 house6 sleep, 6 farm garden, 10 market-stall1 work, 14 bath-pool2 bathe, 16 park-bench2 relax, 18 square-fountain chat, 19.5 tavern-table4 eat, 22 house6 sleep'),
  }),
  person('sabine', {
    name: 'Sabine', female: true, age: 33, role: 'Merchant', job: 'merchant', lv: 24,
    look: look('#e8b98f', '#3a1f2b', 'wavy', '#8a5a9a', 'merchant', '#6b2e5f', '#e6c15a', 1.02, 'scarf'),
    traits: ['sly', 'ambitious', 'flirty', 'frugal'], likes: ['jewel', 'shiny', 'drink', 'old'], loves: ['pearl-earrings', 'ruby-brooch'], hates: ['fish', 'handmade'],
    friends: ['pell', 'juniper', 'amrita'],
    bio: 'Can price a room before the door has shut behind her. Sells fairly, smiles unfairly, and covers every bad harvest in the valley without telling a soul.',
    home: 'house7',
    schedule: plan('0 house7 sleep, 8 market-stall2 shop, 9 store-counter work, 13 square-bench4 eat, 14 store-counter work, 19 tavern-table3 drink, 21 square-fountain walk, 22.5 house7 sleep'),
    weekend: plan('0 house7 sleep, 10 store-counter work, 14 market-stall2 shop, 16 bath-pool1 bathe, 18 park-bench1 relax, 20 tavern-table3 drink, 23.5 house7 sleep'),
  }),
  person('wren', {
    name: 'Wren', female: true, age: 29, role: 'Hunter', job: 'hunter', lv: 47, joins: true,
    look: look('#c68a5e', '#4a2f1d', 'short', '#9a7a2a', 'hunter', '#4f5d34', '#a8743d', 1.0, 'hood'),
    traits: ['outdoorsy', 'guarded', 'animal-friend', 'loyal'], likes: ['meat', 'handmade', 'warm', 'herb'], loves: ['boar-roast', 'owl-feather'], hates: ['jewel', 'sweet'],
    friends: ['garrick', 'rowan', 'sylvaine'],
    bio: 'Speaks in short sentences and means all of them. Learned the bow from old Garrick, and patience from the deer.',
    home: 'house8',
    schedule: plan('0 house8 sleep, 5 town-gate walk, 7 training-yard train, 10 pond fish, 13 square-bench2 eat, 14.5 town-gate guard, 18 guild-board work, 19 tavern-table4 eat, 21 house8 sleep'),
    weekend: plan('0 house8 sleep, 6 glade-tree walk, 11 glade-fire eat, 14 glade-tree relax, 18 pond fish, 20 tavern-table4 drink, 22 house8 sleep'),
  }),
  person('isolde', {
    name: 'Isolde', female: true, age: 36, role: 'Captain of the guard', job: 'knight', lv: 58, joins: true,
    look: look('#f1cdb0', '#d8d3c8', 'short', '#5b7f95', 'knight', '#7d8ba0', '#8c1f2f', 1.1),
    traits: ['serious', 'brave', 'loyal', 'proud'], likes: ['weapon', 'drink', 'old', 'fire'], loves: ['fine-whetstone', 'poem-book'], hates: ['sweet', 'funny'],
    friends: ['hal', 'elsbeth', 'tamsin'],
    bio: 'Held the south gate alone for a night, once, and dislikes the song about it. Off duty she reads terrible romances and will deny it.',
    home: 'house9',
    schedule: plan('0 house9 sleep, 5.5 training-yard train, 8 town-gate guard, 12 guild-yard eat, 13 square-fountain guard, 17 training-yard train, 19 bath-pool1 bathe, 20.5 tavern-table2 drink, 22 house9 sleep'),
    weekend: plan('0 house9 sleep, 7 town-gate guard, 11 chapel-pew2 pray, 13 library-table2 read, 16 graveyard walk, 18 training-yard train, 20 tavern-table2 drink, 22.5 house9 sleep'),
  }),
  person('coralie', {
    name: 'Coralie', female: true, age: 38, role: 'Keeper of the bathhouse', job: 'acolyte', lv: 16, joins: true,
    look: look('#a86f49', '#5c2a1e', 'curly', '#3a7f86', 'dress', '#3f9aa3', '#f3d9c4', 1.03, 'flower'),
    traits: ['easygoing', 'flirty', 'neat', 'generous'], likes: ['flower', 'herb', 'sea', 'music', 'cosy'], loves: ['rose-soap', 'perfume'], hates: ['weapon', 'meat'],
    friends: ['mira', 'nerissa', 'juniper'],
    bio: 'A widow of seven years, a healer by training, and the calmest voice in Hollowmere. Believes most quarrels are only tired feet.',
    home: 'house10',
    schedule: plan('0 house10 sleep, 7 pond walk, 8.5 bath-desk work, 13 park-bench2 eat, 14 bath-desk work, 21 tavern-table1 drink, 22.5 house10 sleep'),
    weekend: plan('0 house10 sleep, 9 market-stall3 shop, 11 bath-desk work, 16 cove-rocks relax, 20 tavern-table1 chat, 23 house10 sleep'),
  }),

  /* ----- The women of the wider world ----- */
  person('sylvaine', {
    name: 'Sylvaine', female: true, species: 'elf', age: 212, role: 'Elder singer of Fernhollow', job: 'bard', lv: 48, joins: true,
    look: look('#f2dcc4', '#cfe0a8', 'hime', '#5f9f6a', 'gown', '#4f8a5b', '#e8e0b0', 1.1, 'elf-ears', 'leaves'),
    traits: ['musical', 'patient', 'proud', 'outdoorsy'], likes: ['music', 'flower', 'herb', 'old'], loves: ['moonbell', 'music-box'], hates: ['meat', 'fire'],
    friends: ['kitsa', 'faye', 'corvin', 'wren'],
    bio: 'Two centuries a grown woman of the wood, twice an ambassador, once a widow. Remembers when Hollowmere was three huts and a goat.',
    home: 'glade-hut2',
    schedule: plan('0 glade-hut2 sleep, 6 glade-tree perform, 10 glade-fire work, 13 glade-fire eat, 14.5 glade-tree relax, 19 glade-fire perform, 23 glade-hut2 sleep'),
    weekend: plan('0 glade-hut2 sleep, 7 glade-tree walk, 12 glade-fire eat, 15 glade-tree perform, 20 glade-fire chat, 23.5 glade-hut2 sleep'),
    visit: { every: 6, on: 3, schedule: plan('0 glade-hut2 sleep, 8 park-bench1 relax, 11 library-table1 read, 14 square-fountain chat, 17 tavern-stage perform, 21 glade-hut2 sleep') },
  }),
  person('kitsa', {
    name: 'Kitsa', female: true, species: 'fox folk', age: 131, role: 'Trickster and trader of Fernhollow', job: 'rogue', lv: 44, joins: true,
    look: look('#f0c9a5', '#d8692a', 'long', '#d9a21b', 'rogue', '#a83a2a', '#f2e2c4', 1.0, 'fox-ears', 'fox-tail'),
    traits: ['sly', 'witty', 'flirty', 'free-spirit'], likes: ['shiny', 'funny', 'fruit', 'drink'], loves: ['plum-wine', 'joke-book'], hates: ['herb', 'tool'],
    friends: ['sylvaine', 'faye', 'pell'],
    bio: 'A fox woman in the prime of a long life, retired from burglary, mostly. Plays cards for secrets because they spend better than coin.',
    home: 'glade-hut1',
    schedule: plan('0 glade-fire drink, 2 glade-hut1 sleep, 10 glade-tree relax, 13 glade-fire eat, 15 glade-tree work, 19 glade-fire chat'),
    weekend: plan('0 glade-fire drink, 3 glade-hut1 sleep, 11 glade-fire eat, 14 glade-tree walk, 18 glade-fire perform'),
    visit: { every: 5, on: 2, schedule: plan('0 glade-hut1 sleep, 10 market-stall3 shop, 13 square-bench4 relax, 16 store-counter chat, 18 tavern-table3 drink, 23 glade-hut1 sleep') },
  }),
  person('faye', {
    name: 'Faye', female: true, species: 'harpy', age: 28, role: 'Sky courier', job: 'archer', lv: 34, joins: true,
    look: look('#d9a57c', '#4f7fb0', 'messy', '#e0a030', 'archer', '#4a78a8', '#f0e6d2', 0.96, 'feather-wings'),
    traits: ['outgoing', 'brave', 'messy', 'competitive'], likes: ['shiny', 'fruit', 'trophy', 'warm'], loves: ['sea-glass', 'glyph-feather'], hates: ['cosy', 'book'],
    friends: ['kitsa', 'sylvaine', 'rowan'],
    bio: 'Carries letters between towns and holds the record from the keep to the coast. A grown harpy with a loud laugh, strong shoulders and no indoor voice.',
    home: 'glade-hut1',
    schedule: plan('0 glade-hut1 sleep, 6 glade-tree walk, 8 cove-rocks work, 12 glade-fire eat, 14 glade-tree train, 18 glade-fire chat, 22 glade-hut1 sleep'),
    weekend: plan('0 glade-hut1 sleep, 8 glade-tree relax, 12 cove-rocks fish, 17 glade-fire eat, 20 glade-tree chat, 23 glade-hut1 sleep'),
    visit: { every: 4, on: 1, schedule: plan('0 glade-hut1 sleep, 7 town-gate work, 9 guild-desk work, 12 square-fountain eat, 14 training-yard train, 17 tavern-table4 drink, 21 glade-hut1 sleep') },
  }),
  person('nerissa', {
    name: 'Nerissa', female: true, species: 'merfolk', age: 96, role: 'Pearl diver of the cove', job: 'mage', lv: 30, joins: true,
    look: look('#c9d8c8', '#2f8f8f', 'wavy', '#2a6f9f', 'swim-wrap', '#2f7f9a', '#f0c9b0', 1.02, 'fish-tail', 'scales'),
    traits: ['curious', 'romantic', 'musical', 'shy'], likes: ['sea', 'jewel', 'music', 'book'], loves: ['pearl-earrings', 'music-box'], hates: ['fish', 'fire'],
    friends: ['coralie', 'bram', 'faye'],
    bio: 'A mermaid of middle years by her people\'s count, who maps the sea floor for love of it. Collects dry-land words and uses them with care. "Umbrella" is her favourite.',
    home: 'cove-pool',
    schedule: plan('0 cove-pool sleep, 7 cove-rocks work, 12 cove-pool eat, 14 cove-rocks fish, 18 cove-pool perform, 21 cove-rocks relax, 23 cove-pool sleep'),
    weekend: plan('0 cove-pool sleep, 8 cove-rocks relax, 13 cove-pool chat, 16 cove-rocks read, 20 cove-pool perform, 23 cove-pool sleep'),
    visit: { every: 6, on: 5, schedule: plan('0 cove-pool sleep, 9 pond relax, 12 square-fountain chat, 14 library-table2 read, 17 bath-pool2 bathe, 20 cove-pool relax, 22 cove-pool sleep') },
  }),
  person('zahra', {
    name: 'Zahra', female: true, species: 'lamia', age: 41, role: 'Dancer and duellist of the oasis', job: 'assassin', lv: 50, joins: true,
    look: look('#a8693f', '#1d1420', 'long', '#d8b020', 'dancer', '#8f2f3f', '#e8b840', 1.08, 'snake-tail', 'scales', 'circlet'),
    traits: ['proud', 'flirty', 'night-owl', 'jealous'], likes: ['spicy', 'jewel', 'music', 'warm'], loves: ['spice-box', 'ruby-brooch'], hates: ['sea', 'funny'],
    friends: ['amrita', 'pell', 'morwen'],
    bio: 'A lamia who dances for kings on her own terms and duels for the same reason. Has been painted eleven times and approves of two.',
    home: 'oasis-tent2',
    schedule: plan('0 oasis-pool perform, 2 oasis-tent2 sleep, 11 oasis-stall shop, 13 oasis-pool relax, 16 oasis-pool train, 19 oasis-pool perform'),
    weekend: plan('0 oasis-pool drink, 3 oasis-tent2 sleep, 12 oasis-pool bathe, 15 oasis-stall chat, 18 oasis-pool perform'),
    visit: { every: 7, on: 4, schedule: plan('0 oasis-tent2 sleep, 11 bath-pool1 bathe, 14 market-stall3 shop, 17 square-bench3 relax, 19 tavern-stage perform, 23 oasis-tent2 sleep') },
  }),
  person('amrita', {
    name: 'Amrita', female: true, species: 'djinn', age: 480, role: 'Keeper of the oasis', job: 'wizard', lv: 62, joins: true,
    look: look('#6f8fc0', '#241a3a', 'ponytail', '#f0c040', 'robe', '#3a3f8f', '#f0b840', 1.12, 'circlet', 'glow'),
    traits: ['cheerful', 'generous', 'proud', 'curious'], likes: ['spicy', 'sweet', 'book', 'shiny'], loves: ['lamp-brass', 'date-loaf'], hates: ['tool', 'old'],
    friends: ['zahra', 'pell', 'sabine'],
    bio: 'A djinn of nearly five centuries who answers to nobody\'s lamp. Grants no wishes, gives excellent advice, and considers the second worth more.',
    home: 'oasis-tent2',
    schedule: plan('0 oasis-tent2 sleep, 7 oasis-pool pray, 9 oasis-stall work, 13 oasis-stall eat, 15 oasis-pool work, 19 oasis-pool chat, 23 oasis-tent2 sleep'),
    weekend: plan('0 oasis-tent2 sleep, 9 oasis-pool relax, 12 oasis-stall shop, 15 oasis-pool read, 19 oasis-pool perform, 23.5 oasis-tent2 sleep'),
    visit: { every: 6, on: 1, schedule: plan('0 oasis-tent2 sleep, 9 library-desk read, 12 tavern-table2 eat, 14 store-counter shop, 16 chapel-pew2 chat, 18 square-fountain chat, 21 oasis-tent2 sleep') },
  }),
  person('yukina', {
    name: 'Yukina', female: true, species: 'snow spirit', age: 264, role: 'Hostess of the lodge', job: 'sage', lv: 64, joins: true,
    look: look('#e8eef6', '#dfe8f4', 'hime', '#7fa8d8', 'robe', '#9fb8d8', '#f4f8ff', 1.05, 'glow'),
    traits: ['gloomy', 'neat', 'patient', 'loyal'], likes: ['book', 'music', 'cosy', 'flower'], loves: ['moonbell', 'frost-sorbet'], hates: ['spicy', 'fire'],
    friends: ['freydis', 'odette'],
    bio: 'A snow spirit, a woman grown before the lodge had a roof. Keeps the baths hot for others and her own tea iced. Writes poems of exactly eleven words.',
    home: 'lodge-room1',
    schedule: plan('0 lodge-room1 sleep, 6 lodge-hearth work, 11 lodge-spring work, 14 lodge-hearth eat, 15 lodge-spring walk, 18 lodge-hearth read, 23 lodge-room1 sleep'),
    weekend: plan('0 lodge-room1 sleep, 7 lodge-spring walk, 10 lodge-hearth work, 15 lodge-spring relax, 19 lodge-hearth perform, 23.5 lodge-room1 sleep'),
    visit: { every: 7, on: 6, schedule: plan('0 lodge-room1 sleep, 8 graveyard walk, 10 library-table1 read, 14 park-bench2 relax, 17 chapel-pew1 pray, 19 lodge-hearth relax, 21 lodge-room1 sleep') },
  }),
  person('freydis', {
    name: 'Freydis', female: true, species: 'wolf folk', age: 32, role: 'Wrestler and guide of the snowfield', job: 'monk', lv: 60, joins: true,
    look: look('#e0b08a', '#8a8f99', 'braid', '#d8a030', 'furs', '#6a5a4a', '#c04a3a', 1.12, 'wolf-ears', 'wolf-tail'),
    traits: ['hot-headed', 'loyal', 'foodie', 'brave'], likes: ['meat', 'drink', 'trophy', 'fire', 'warm'], loves: ['boar-roast', 'ale'], hates: ['book', 'herb'],
    friends: ['yukina', 'isolde', 'osric'],
    bio: 'Wolf woman, champion of nine winters, and the best mountain guide alive. Shows affection by arm wrestling and by saving you the crispy bit.',
    home: 'lodge-room2',
    schedule: plan('0 lodge-room2 sleep, 6 lodge-spring train, 9 lodge-hearth eat, 10 lodge-spring work, 16 lodge-spring bathe, 18 lodge-hearth drink, 23 lodge-room2 sleep'),
    weekend: plan('0 lodge-hearth drink, 1 lodge-room2 sleep, 9 lodge-hearth eat, 12 lodge-spring train, 16 lodge-spring bathe, 19 lodge-hearth chat'),
    visit: { every: 5, on: 4, schedule: plan('0 lodge-room2 sleep, 9 training-yard train, 13 tavern-table2 eat, 15 smithy-counter shop, 17 guild-yard train, 19 tavern-table2 drink, 23 lodge-room2 sleep') },
  }),
  person('morwen', {
    name: 'Morwen', female: true, age: 140, role: 'Witch of the marsh', job: 'alchemist', lv: 60, joins: true,
    look: look('#e6c4a8', '#5a2f4a', 'messy', '#6f9f3a', 'robe', '#3f2f4f', '#7fae4a', 1.0, 'witch-hat'),
    traits: ['witty', 'grumpy', 'night-owl', 'honest'], likes: ['herb', 'old', 'drink', 'book'], loves: ['odd-skull', 'blue-herb'], hates: ['sweet', 'shiny'],
    friends: ['lilith', 'zahra', 'odette'],
    bio: 'A woman grown well over a century ago; witches keep. Moved to the marsh for the quiet and got frogs. Makes the best medicine in the land and the worst small talk, both on purpose.',
    home: 'marsh-hut-in',
    schedule: plan('0 marsh-hut brew, 2 marsh-hut-in sleep, 11 marsh-hut garden, 14 marsh-hut brew, 19 marsh-hut eat, 20 marsh-hut read'),
    weekend: plan('0 marsh-hut brew, 3 marsh-hut-in sleep, 12 marsh-hut relax, 17 marsh-hut drink, 21 marsh-hut brew'),
    visit: { every: 5, on: 3, schedule: plan('0 marsh-hut-in sleep, 9 marsh-hut brew, 11 store-counter shop, 13 graveyard walk, 16 chapel-infirmary work, 19 tavern-table3 drink, 22 marsh-hut-in sleep') },
  }),
  person('lilith', {
    name: 'Lilith', female: true, species: 'demon', age: 391, role: 'Demon scholar', job: 'wizard', lv: 75, joins: true,
    look: look('#d8a8a8', '#2a1020', 'long', '#c03040', 'gown', '#4a1530', '#c9a04a', 1.1, 'horns', 'bat-wings'),
    traits: ['bookworm', 'witty', 'romantic', 'proud'], likes: ['book', 'old', 'jewel', 'drink', 'music'], loves: ['old-tome', 'red-rose'], hates: ['trophy', 'fish'],
    friends: ['morwen', 'odette'],
    bio: 'Professor emerita of a university that is now under a lake. Four hundred years of footnotes, a dry voice and an unreasonable weakness for roses.',
    home: 'marsh-hut-in',
    schedule: plan('0 marsh-hut read, 1 marsh-hut-in sleep, 9 marsh-hut read, 12 library-table2 read, 18 library-table1 work, 21 marsh-hut chat'),
    weekend: plan('0 marsh-hut-in sleep, 10 library-table2 read, 15 park-bench1 read, 18 tavern-table3 drink, 21 marsh-hut read'),
  }),

  /* ----- The men ----- */
  person('aldous', {
    name: 'Aldous', female: false, age: 61, role: 'Mayor', job: 'merchant', lv: 20,
    look: look('#8a5638', '#d8d4cc', 'beard', '#3a2a1a', 'robe', '#7a2f2f', '#d8b04a', 0.99),
    traits: ['outgoing', 'proud', 'generous', 'cautious'], likes: ['drink', 'old', 'sweet', 'cosy'], loves: ['plum-wine', 'star-map'], hates: ['weapon', 'spicy'],
    friends: ['odette', 'garrick', 'sabine'],
    bio: 'Mayor for nineteen years because nobody else would do the paperwork. Odette\'s father, and unbearable about it.',
    home: 'house4',
    schedule: plan('0 house4 sleep, 7 square-fountain walk, 9 square-bench4 work, 12 tavern-table1 eat, 14 guild-desk work, 17 park-bench1 relax, 19 tavern-table1 drink, 21.5 house4 sleep'),
    weekend: plan('0 house4 sleep, 9 chapel-pew2 pray, 11 square-fountain chat, 14 pond fish, 18 tavern-table1 drink, 22 house4 sleep'),
  }),
  person('garrick', {
    name: 'Garrick', female: false, age: 68, role: 'Old hunter', job: 'hunter', lv: 55,
    look: look('#d8a684', '#b8b4ac', 'beard', '#6a7a8a', 'hunter', '#5a4a34', '#8a6a3a', 0.97, 'scarf'),
    traits: ['grumpy', 'loyal', 'early-bird', 'patient'], likes: ['drink', 'meat', 'warm', 'old'], loves: ['wool-scarf', 'boar-roast'], hates: ['sweet', 'shiny'],
    friends: ['wren', 'aldous', 'bram'],
    bio: 'Walked every road on the map before most of them had names. His knees retired; his opinions did not.',
    home: 'house8',
    schedule: plan('0 house8 sleep, 5 pond fish, 9 square-bench2 relax, 12 tavern-table4 eat, 14 guild-yard chat, 17 square-bench2 relax, 18.5 tavern-table4 drink, 20.5 house8 sleep'),
    weekend: plan('0 house8 sleep, 6 pond fish, 11 graveyard walk, 13 training-yard chat, 16 park-bench2 relax, 18 tavern-table4 drink, 21 house8 sleep'),
  }),
  person('bram', {
    name: 'Bram', female: false, age: 44, role: 'Fisherman', job: 'swordsman', lv: 22, joins: true,
    look: look('#c08a60', '#6a3f22', 'beard', '#4a6a8a', 'sailor', '#3f5f7f', '#e8dcc0', 1.06),
    traits: ['angler', 'easygoing', 'lazy', 'witty'], likes: ['drink', 'sea', 'tool', 'funny'], loves: ['ale', 'fish-crownpike'], hates: ['book', 'jewel'],
    friends: ['juniper', 'garrick', 'nerissa'],
    bio: 'Juniper\'s cousin. Has a theory about fish, a theory about clouds and a nap at two. The one that got away grows a hand a year.',
    home: 'house6',
    schedule: plan('0 house6 sleep, 6 pond fish, 10 market-stall3 work, 14 park-bench2 relax, 16 pond fish, 19 tavern-table2 drink, 22.5 house6 sleep'),
    weekend: plan('0 house6 sleep, 8 cove-rocks fish, 15 cove-pool chat, 18 tavern-table2 drink, 23.5 house6 sleep'),
  }),
  person('corvin', {
    name: 'Corvin', female: false, age: 32, role: 'Bard of the Kettle and Crown', job: 'bard', lv: 42, joins: true,
    look: look('#e4bd9a', '#17161c', 'wavy', '#6a5a9a', 'bard', '#4a2f6b', '#d8a83a', 1.04),
    traits: ['musical', 'night-owl', 'witty', 'messy'], likes: ['music', 'drink', 'funny', 'book'], loves: ['music-box', 'plum-wine'], hates: ['tool', 'fish'],
    friends: ['mira', 'sylvaine', 'osric'],
    bio: 'Plays every night, sleeps every morning, rhymes in between. Insists the sad songs are about someone else.',
    home: 'house1',
    schedule: plan('0 tavern-stage perform, 1 house1 sleep, 11 square-bench3 play, 14 library-table2 read, 16 market-stall1 chat, 18 tavern-table3 eat, 19.5 tavern-stage perform'),
    weekend: plan('0 tavern-stage perform, 2 house1 sleep, 12 park-bench1 play, 16 square-fountain perform, 19 tavern-stage perform'),
  }),
  person('tobias', {
    name: 'Tobias', female: false, age: 39, role: 'Carpenter', job: 'merchant', lv: 26,
    look: look('#c08a60', '#33241c', 'short', '#6a4a2a', 'tunic', '#8a6238', '#d8c090', 1.03),
    traits: ['handy', 'shy', 'patient', 'frugal'], likes: ['tool', 'warm', 'handmade', 'fruit'], loves: ['carved-wolf', 'herb-tea'], hates: ['shiny', 'spicy'],
    friends: ['tamsin', 'hal'],
    bio: 'Tamsin\'s brother, and the quiet half of the family. Built most of the chairs in town and winces when people lean back in them.',
    home: 'house3',
    schedule: plan('0 house3 sleep, 7 square-bench1 eat, 8 market-stall1 work, 12 tavern-table3 eat, 13 guild-yard work, 17.5 park-bench1 relax, 19 tavern-table3 eat, 21 house3 sleep'),
    weekend: plan('0 house3 sleep, 8.5 smithy-counter chat, 11 market-stall2 shop, 14 pond relax, 18 bath-pool2 bathe, 20 tavern-table3 drink, 22 house3 sleep'),
  }),
  person('hal', {
    name: 'Hal', female: false, age: 28, role: 'Town guard', job: 'crusader', lv: 42, joins: true,
    look: look('#f0c8a4', '#d8a850', 'short', '#5a8ab0', 'guard', '#6a7a8a', '#8c1f2f', 1.08),
    traits: ['cheerful', 'brave', 'foodie', 'humble'], likes: ['meat', 'sweet', 'weapon', 'funny'], loves: ['honey-cake', 'spiced-skewers'], hates: ['book', 'herb'],
    friends: ['isolde', 'rowan', 'tobias', 'osric'],
    bio: 'The nicest man ever to hold a halberd. Eats for two, stands watch for three, and once apologised to a boar.',
    home: 'house9',
    schedule: plan('0 house9 sleep, 6 town-gate guard, 12 tavern-table1 eat, 13 town-gate guard, 17 training-yard train, 19 tavern-table1 eat, 22 house9 sleep'),
    weekend: plan('0 house9 sleep, 8 market-stall2 eat, 10 square-fountain guard, 15 guild-yard train, 18 tavern-table1 drink, 23 house9 sleep'),
  }),
  person('osric', {
    name: 'Osric', female: false, species: 'minotaur', age: 41, role: 'Cook at the Kettle and Crown', job: 'knight', lv: 48, joins: true,
    look: look('#8a5a3c', '#3a241a', 'shaved', '#4a2f1a', 'apron', '#f0e6d2', '#8a3a2a', 1.12, 'horns'),
    traits: ['foodie', 'kind', 'neat', 'serious'], likes: ['spicy', 'herb', 'fruit', 'handmade'], loves: ['spice-box', 'fish-moonkoi'], hates: ['trophy', 'weapon'],
    friends: ['mira', 'hal', 'freydis'],
    bio: 'A minotaur who left the arena for the kitchen and never missed the applause. Weeps at onions and at good bread, for different reasons.',
    home: 'house1',
    schedule: plan('0 house1 sleep, 6 market-stall3 shop, 8 tavern-kitchen cook, 15 farm walk, 16.5 tavern-kitchen cook, 22 tavern-table4 eat, 23 house1 sleep'),
    weekend: plan('0 house1 sleep, 8 farm chat, 10 pond relax, 12 tavern-kitchen cook, 22 tavern-table4 drink, 23.5 house1 sleep'),
  }),
  person('pell', {
    name: 'Pell', female: false, species: 'goblin', age: 47, role: 'Trader of the oasis', job: 'thief', lv: 36, joins: true,
    look: look('#7fa85a', '#3a4a2a', 'messy', '#d8b030', 'merchant', '#8a5a2a', '#d84a2a', 0.9, 'elf-ears'),
    traits: ['sly', 'frugal', 'curious', 'cheerful'], likes: ['shiny', 'jewel', 'trophy', 'tool'], loves: ['ruby-brooch', 'lamp-brass'], hates: ['cosy', 'flower'],
    friends: ['sabine', 'amrita', 'kitsa'],
    bio: 'A goblin of business with forty-seven years, two ledgers and one honest set of scales, which he will show you if you ask nicely.',
    home: 'oasis-tent1',
    schedule: plan('0 oasis-tent2 sleep, 7 oasis-stall work, 13 oasis-pool eat, 14 oasis-stall work, 20 oasis-pool relax, 22 oasis-tent2 sleep'),
    weekend: plan('0 oasis-tent2 sleep, 8 oasis-stall work, 12 oasis-pool relax, 15 oasis-stall work, 19 oasis-pool drink, 23 oasis-tent2 sleep'),
    visit: { every: 5, on: 0, schedule: plan('0 oasis-tent2 sleep, 9 market-stall3 work, 13 store-counter chat, 15 market-stall3 work, 18 tavern-table3 drink, 22 oasis-tent2 sleep') },
  }),
]);
