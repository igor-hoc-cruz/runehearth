/**
 * Every quest. Goals: kill (MONSTERS id), bring (ITEMS id, handed over), befriend (PEOPLE id, n = friendship reached), reach (MAPS id).
 * `text` is how the giver asks, `done` is what they say when it is finished. `main: true` marks the story, in order.
 */

export const QUESTS = {};

function quest(id, name, giver, lv, goal, reward, text, done, more = {}) {
  QUESTS[id] = { id, name, giver, lv, text, done, needs: [], goal: { n: 1, ...goal }, reward: { exp: 0, jobExp: 0, coins: 0, items: {}, ...reward }, ...more };
}

/* ---------- The story: seven hearths, one hunger ---------- */

let before = null;
function story(id, ...rest) {
  quest(id, ...rest, { main: true, needs: before ? [before] : [] });
  before = id;
}
story('main-1', 'A Key and a Kettle', 'aldous', 1, { kill: 'dewblob', n: 5 }, { exp: 30, jobExp: 25, coins: 120, items: { 'tonic-red': 5, bread: 2 } },
  'Welcome to Hollowmere! The cottage by the farm is yours, leaks and all. One favour first: the Dewblobs in the meadow have started bouncing on people\'s laundry. Could you thin them out? Five should do it.',
  'Splendid. The laundry thanks you, and so do I. You will find we are a town of small favours.');
story('main-2', 'Something in the Hedge', 'isolde', 4, { kill: 'thistletusk', n: 6 }, { exp: 260, jobExp: 200, coins: 300, items: { 'militia-sword': 1, 'tonic-red': 5 } },
  'Thistletusks used to run from us. This spring they charge on sight. I want six fewer of them on the road, and I want to know what changed.',
  'You are steadier than you look. Their eyes were grey, you say? Then it is not only the boars. Go and see the mine.');
story('main-3', 'The Mine Went Quiet', 'tamsin', 9, { reach: 'mine' }, { exp: 500, jobExp: 400, coins: 350, items: { 'ore-rough': 3, 'tonic-amber': 3 } },
  'My ore stopped coming in spring. The miners came home and will not say why. The door is east of the meadow. Just look inside, and come back with all your fingers.',
  'Tools still hanging, lamps still lit, nobody home. I do not like that. Take these. You will be going back down.');
story('main-4', 'The Deep Dug Back', 'tamsin', 18, { kill: 'gravelmaw', n: 1 }, { exp: 7000, jobExp: 5000, coins: 2500, items: { 'ore-rough': 8, 'steel-longblade': 1 } },
  'There is a thing at the bottom made of everything they dug through. It ate my best pick and two walls. Break it, and I will make sure you never pay for a dent again. Well, nearly never.',
  'You broke a hill! And this in the middle of it, a hearthstone, stone cold. Every old town had one burning. Ask Elsbeth what it means when one goes out.');
story('main-5', 'Cold Hearths', 'elsbeth', 20, { reach: 'shore' }, { exp: 3000, jobExp: 2200, coins: 800, items: { 'holy-water': 5, 'prayer-beads': 1 } },
  'Seven hearths were lit to keep the dark fed on nothing. Ours is one. There was another on Gullrest Shore, in the old light. Please, go and see whether it still burns.',
  'Out as well. Then the grey eyes, the mine, all of it is one hunger, moving toward us. Forgive me. I need a moment, and then I need you to travel further.');
story('main-6', 'Ask the Sand', 'zahra', 30, { bring: 'scorpion-tail', n: 8 }, { exp: 9000, jobExp: 6500, coins: 3000, items: { 'tonic-gold': 8, 'ring-of-grace': 1 } },
  'You want the way to the buried church? The door is sealed with glass, and only glass that has stung will open it. Eight tails from the Glasstails. I would help, but I would rather watch.',
  'Quick hands. I may have watched more than I needed to. The door will open for you now. Listen for a bell, and when you hear it, do not answer.');
story('main-7', 'The Last Note', 'elsbeth', 42, { kill: 'knellmourn', n: 1 }, { exp: 45000, jobExp: 32000, coins: 12000, items: { 'ore-fine': 3, 'moonstone-ring': 1 } },
  'The Sunken Crypt was the third hearth. Its bell drowned with it, and what is left has been ringing ever since. Let it be quiet at last. Go gently, if it allows that.',
  'I heard it stop. All the way from here, I heard it stop. Three hearths found, and all three eaten. There is a woman in the marsh who counts such things.');
story('main-8', 'The Counting Witch', 'morwen', 46, { bring: 'gloom-spore', n: 12 }, { exp: 30000, jobExp: 21000, coins: 8000, items: { 'draught-clarity': 5, 'dew-circlet': 1 } },
  'I have been counting dark hearths for ninety years, and I can tell you where the next one goes out. I need twelve gloom spores and no small talk. You may bring small talk if it is good.',
  'The smoke bends north. Something with wings is lying on the hearth in the snow, and it is not keeping it warm. Stay for tea. The world has until morning.');
story('main-9', 'Winter Has a Shape', 'freydis', 62, { kill: 'rimewing', n: 1 }, { exp: 140000, jobExp: 95000, coins: 30000, items: { 'drakehide-coat': 1, 'ore-fine': 5 } },
  'My grandmother hunted Rimewing and lost an eye. My mother hunted it and lost the trail. I found the trail. You are coming with me, or you are going first. West shelf, past the frozen river.',
  'Ha! It fell like a mountain sitting down. Under it, a hearth, dead as the others. But warm at the edges. We are close behind it now, you and I.');
story('main-10', 'What the King Wrote', 'lilith', 72, { bring: 'sentry-rune', n: 10 }, { exp: 120000, jobExp: 80000, coins: 22000, items: { 'old-tome': 1, 'tonic-indigo': 10, 'unwritten-book': 1 } },
  'The stone sentries of Aurelin each carry one word of the king\'s last order. Bring me ten and I can read it. I have wanted to for three hundred years. Do not hurry on my account. Actually, do.',
  'He fed it. The king opened the sixth hearth himself, and it has worn his castle ever since. Its name is Vhorrak. Say it once, so you know you can, and then let us not.');
story('main-11', 'The Door Without a Handle', 'isolde', 80, { reach: 'keep' }, { exp: 90000, jobExp: 60000, coins: 20000, items: { 'tonic-dawn': 2, dawnwall: 1 } },
  'North of Aurelin there is a keep with no smoke, no birds and no handle on the gate. Six hearths ended there. Get inside and get back out. That second part is an order.',
  'You came back. Good. I had a speech ready for the other case and I hated it. Rest tonight. Eat something. Talk to the people you love. Then we finish this.');
story('main-12', 'The Hungry Dark', 'aldous', 90, { kill: 'vhorrak', n: 1 }, { exp: 900000, jobExp: 500000, coins: 150000, items: { 'hearth-pendant': 1, 'promise-ring': 1, 'hearth-feast': 5 } },
  'When you came here I gave you a cottage with a leaking roof. I did not know I was handing over the town. Vhorrak has eaten six hearths. Ours is the seventh, and it is burning high tonight, for you. Go and put an end to supper.',
  'Look outside. They have lit every lamp in Hollowmere, and nobody told them to. You are home, my boy. Do see about that roof.');

/* ---------- Favours in town ---------- */

quest('soup-of-the-day', 'Soup of the Day', 'mira', 1, { bring: 'forest-mushroom', n: 6 }, { exp: 60, jobExp: 45, coins: 180, items: { 'mushroom-skillet': 2 } },
  'I wrote mushroom skillet on the board before checking whether I had mushrooms. Six would save me. The Puffcaps in the meadow never mind sharing.',
  'You are my favourite person until closing time. Sit down, I will bring you one with extra butter.');
quest('lost-carrots', 'The Carrot Question', 'juniper', 2, { kill: 'cloverhop', n: 8 }, { exp: 70, jobExp: 55, coins: 150, items: { 'carrot-seed': 6, 'turnip-seed': 6 } },
  'I love a Cloverhop as much as anyone, but they have taken a whole row. Chase off eight and I will set you up with seeds for that sad patch behind your house.',
  'They left one carrot with a bite in it, as a message. Here, plant these. Water in the morning, and talk to them if nobody is looking.');
quest('first-catch', 'First Catch', 'bram', 1, { bring: 'fish-minnow', n: 3 }, { exp: 50, jobExp: 40, coins: 120, items: { 'grilled-fish': 3, salt: 5 } },
  'A man who cannot fish is only standing near water. Catch me three minnows in the town pond and I will call you a neighbour.',
  'Look at them! Tiny! Terrible! We all start somewhere. Mine was a boot.');
quest('good-company', 'Good Company', 'mira', 1, { befriend: 'corvin', n: 25 }, { exp: 120, jobExp: 90, coins: 200, items: { 'plum-wine': 1, 'honey-cake': 2 } },
  'Corvin plays every night, and every night he goes home alone and hums. Be a friend to him, would you? He pretends he does not need one.',
  'He whistled on the way in today. You did that. I am putting it on the house, whatever it is.');
quest('new-strings', 'New Strings', 'corvin', 14, { bring: 'spider-silk', n: 6 }, { exp: 1500, jobExp: 1100, coins: 600, items: { 'tavern-lute': 1, 'music-box': 1 } },
  'My lute has four strings and the song has six. Silkstalkers in the woods spin the best silk there is. Bring me six lengths. I will write you a verse, a flattering one.',
  'Listen to that! It practically plays without me. Take the spare lute, before I learn to be replaced.');
quest('honest-steel', 'Honest Steel', 'tamsin', 11, { bring: 'iron-lump', n: 10 }, { exp: 900, jobExp: 700, coins: 700, items: { 'round-shield': 1, 'ore-rough': 2 } },
  'Ten lumps of iron from the mine. Not nine and a rock. I can tell.',
  'Ten. And you wiped them. Who raised you? Take a shield, I made it on a good day.');
quest('overdue', 'Long Overdue', 'odette', 15, { bring: 'owl-feather', n: 8 }, { exp: 1600, jobExp: 1300, coins: 500, items: { 'apprentice-staff': 1, 'star-map': 1 } },
  'I am copying a book that may only be written with a silent quill. No, I do not know who made that rule. Hush feathers, please, eight of them. The Hushowls will give up a few if you ask firmly.',
  'Perfect. Not a scratch of sound. I shall mention you in the footnotes, which is where the interesting people are.');
quest('fever-week', 'Fever Week', 'elsbeth', 6, { bring: 'green-herb', n: 8 }, { exp: 300, jobExp: 250, coins: 250, items: { panacea: 2, 'holy-water': 3 } },
  'Half the street has a cough and the other half is pretending not to. Eight green herbs would see us through. They grow where the Leafnibs feed.',
  'Bless you. Truly, that is my job, so it counts double. Hal has stopped sneezing on the prisoners we do not have.');
quest('timber-debt', 'Knock on Wood', 'tobias', 9, { bring: 'bark-chip', n: 10 }, { exp: 750, jobExp: 600, coins: 450, items: { 'bookcase-oak': 1, 'table-round': 1 } },
  'Barklings shed. That wood is still alive, see, so a chair made from it leans in when you talk. Ten good pieces, and I will furnish that empty room of yours.',
  'Feel that. Warm. Here, a bookcase and a table, and mind they do not gossip about each other.');
quest('window-dressing', 'Window Dressing', 'sabine', 20, { bring: 'sea-glass', n: 5 }, { exp: 2600, jobExp: 1900, coins: 1500, items: { 'silver-comb': 1, 'warp-feather': 3 } },
  'People buy what glitters next to what they need. I want five pieces of sea glass for my window. I pay fairly, which is a thing I only say to people I intend to keep.',
  'Oh, that is lovely. Hold still, let me see it against you. Yes. A comb for your trouble. Give it to someone who will notice.');
quest('old-debts', 'The One That Got Away', 'garrick', 18, { kill: 'old-mossback', n: 1 }, { exp: 6000, jobExp: 4500, coins: 2200, items: { 'horn-bow': 1, 'aged-brandy': 1 } },
  'Forty years I have tracked Old Mossback, and forty years I have found a reason to go home. My knees have made the decision for me. South-east of the woods. Say sorry from me, before or after.',
  'So it is done. Funny, I thought I would be gladder. Sit with me a while. This bottle was for the day I did it myself.');
quest('soft-soap', 'Soft Soap', 'coralie', 12, { bring: 'honey', n: 8 }, { exp: 1000, jobExp: 800, coins: 400, items: { 'rose-soap': 3, perfume: 1 } },
  'Honey soap, that is my idea for the winter. Eight jars, darling, and try to come back without too many stings. Though if you do, I have a pool for that.',
  'Oh, smell that. You are getting the first three bars, and the good towels, whenever you like.');
quest('quiet-night', 'A Quiet Night', 'hal', 22, { kill: 'brinegull', n: 12 }, { exp: 4200, jobExp: 3000, coins: 1200, items: { 'guard-spear': 1, coffee: 5 } },
  'One of those gulls followed me home from the shore. Ate my supper. Looked at me the whole time. Twelve of them, please. It is a matter of pride.',
  'I slept. A whole night! Take my spare spear, I lean on the other one.');
quest('true-aim', 'A Second Arrow', 'wren', 26, { bring: 'hawk-feather', n: 5 }, { exp: 5500, jobExp: 4000, coins: 1600, items: { 'gull-bow': 1, 'arrow-star': 100 } },
  'Most people practise until they hit. I practise until I cannot miss. I need good fletching for that. Five hawk feathers. The Brinegulls steal them for their nests.',
  'Straight, clean, none of them chewed. You looked at each one, did you not? Good. Take the bow. I had started thinking of it as yours.');

/* ---------- Further from home ---------- */

quest('glade-guest', 'A Guest of the Glade', 'sylvaine', 12, { befriend: 'sylvaine', n: 30 }, { exp: 1800, jobExp: 1500, coins: 0, items: { 'gale-cape': 1, 'moonbell-seed': 4 } },
  'Your kind comes to the glade to cut, or to be cured. Come once for no reason at all. Come again. Let the tree learn your step.',
  'It leaned toward you this morning. It has not leaned for anyone since my grandmother. Wear this, and the wood will know whose friend you are.');
quest('fox-errand', 'Entirely Legal Errand', 'kitsa', 15, { bring: 'shiny-shell', n: 9 }, { exp: 1700, jobExp: 1300, coins: 900, items: { 'fox-mask': 1, 'swift-shoes': 1 } },
  'Nine shiny shells. Do not ask. All right, ask. I am building something and it needs to sparkle, and Faye says I cannot, so now I have to.',
  'Ha! It is a mirror ball! For dancing! Faye cried, happily I think. Here, shoes. Yours are so slow it hurts to watch.');
quest('tangled-tide', 'Tangled Tide', 'nerissa', 24, { kill: 'kelp-viper', n: 12 }, { exp: 7000, jobExp: 5000, coins: 1500, items: { 'tide-pearl': 1, 'pearl-earrings': 1 } },
  'The vipers have come into the shallows, where the little ones learn to swim. I can sing the crabs away, but snakes are deaf, and rude. Twelve, if you are as brave as you are dry.',
  'They swam to the far rocks today and back, laughing the whole way. This is a pearl that breathes. Keep it close and it will remember me to you.');
quest('three-wishes', 'Three Small Wishes', 'amrita', 34, { bring: 'sun-scale', n: 10 }, { exp: 13000, jobExp: 9500, coins: 3500, items: { 'ruby-brooch': 1, 'cinder-mantle': 1 } },
  'Everyone asks the djinn for wishes. Nobody asks if she has any. I have three. One: ten sun scales for my lamp. The other two, I will tell you when you come back.',
  'It shines like the first morning. Two: that you stay for the coffee. Three stays mine a little longer, if you do not mind the mystery.');
quest('dig-site', 'A Fair Finder\'s Fee', 'pell', 36, { kill: 'burrowmaw', n: 8 }, { exp: 15000, jobExp: 11000, coins: 6000, items: { 'spice-box': 1, 'tonic-white': 5 } },
  'Pell has found a dig. Very old, very valuable, very full of Burrowmaws. You remove eight big worms, Pell removes the, ah, history. Everybody wins but the worms.',
  'Beautiful work! Pell found a king\'s own toothbrush. Priceless. Truly, nobody will name a price. Here, take money, it is simpler.');
quest('snow-letters', 'Letters in the Snow', 'yukina', 57, { bring: 'frost-shard', n: 8 }, { exp: 48000, jobExp: 34000, coins: 9000, items: { 'snow-boots': 1, 'frost-sorbet': 5 } },
  'I write letters on ice, and in spring they reach whoever they were meant for. I am out of clear ice. Eight frost shards would do. You may ask who I write to. I may even answer.',
  'So clear that I can see your face through it. That was the letter, in case you were wondering. Go on, before I melt.');
quest('proper-supper', 'A Proper Supper', 'osric', 40, { bring: 'crab-meat', n: 10 }, { exp: 12000, jobExp: 9000, coins: 3000, items: { 'crab-bisque': 5, 'horned-helm': 1 } },
  'Ten portions of crab. Fresh. If it is not fresh I will know, I will say nothing, and I will be sad all evening. You do not want to see that.',
  'Sweet as a summer morning. Sit. Eat. And take the helm, it never fit over mine.');

/* ---------- The hunting board: these come back ---------- */

const contract = (id, name, lv, monster, n, exp, coins, items, text) =>
  quest(id, `Contract: ${name}`, 'rowan', lv, { kill: monster, n }, { exp, jobExp: Math.round(exp * 0.7), coins, items }, text, 'Signed, stamped, paid. The board will have more tomorrow, it always does.', { repeat: true });
contract('hunt-puffcap', 'Puffcap Trouble', 3, 'puffcap', 10, 130, 200, { 'tonic-red': 3 }, 'Spores in the flour again. Ten Puffcaps, meadow. The baker is sneezing too hard to sign, so I signed for him.');
contract('hunt-briarwolf', 'Thorns on the Road', 12, 'briarwolf', 15, 1400, 700, { 'tonic-amber': 3 }, 'A pack is stopping carts in Whisperwood. Fifteen Briarwolves. They fight together, so do not go in tired.');
contract('hunt-rustjaw', 'Pick Eaters', 16, 'rustjaw', 15, 2200, 1000, { 'ore-rough': 2 }, 'Fifteen Rustjaws, Old Mine. Hide anything metal. Yes, I know what you are wearing.');
contract('hunt-dustjackal', 'The Last Laugh', 32, 'dustjackal', 20, 11000, 3500, { 'tonic-gold': 4 }, 'Twenty Dustjackals. The caravans say the laughing is worse than the biting. The caravans have not been bitten.');
contract('hunt-hollowplate', 'Empty Suits', 42, 'hollowplate', 20, 20000, 6000, { 'ore-fine': 1 }, 'Twenty Hollowplates in the crypt. Knock first. If nobody answers, that is them.');
contract('hunt-mirejaw', 'Mind the Boardwalk', 47, 'mirejaw', 20, 24000, 7500, { panacea: 3 }, 'Twenty Mirejaws, Sallow Marsh. One of them swallowed a signpost. If you find it, we would like it back.');
contract('hunt-rimefang', 'White Teeth', 57, 'rimefang', 25, 60000, 12000, { 'tonic-white': 5 }, 'Twenty-five Rimefangs. If you hear one howl, count to three. By three you will know where the others are.');
contract('hunt-glyph-hawk', 'Eyes on the Sky', 72, 'glyph-hawk', 25, 130000, 22000, { 'ore-fine': 2 }, 'Twenty-five Glyph Hawks over Aurelin. Look up. Keep looking up. Also watch your feet, it is a ruin.');
contract('hunt-ashplate', 'Put Out the Fires', 84, 'ashplate', 30, 260000, 40000, { 'ore-fine': 3, 'tonic-indigo': 3 }, 'Thirty Ashplates, in the keep. I am supposed to say something funny here. Just come back, all right?');
