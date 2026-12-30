/**
 * Everything between people: talk, friendship, love, dates, marriage, jealousy, gossip and who comes along to fight.
 *
 * S.social[personId] = { met, friend: -100..100, love: 0..100, tie: null|'steady'|'engaged'|'married'|'ex', since: day of the tie,
 *   feel: how she feels towards him just now (-60..60, fades), known: [traits], tastes: [tags], loved: [items], hated: [tags], memories: [{ what, day, text }],
 *   stale: { [interaction]: { n, until } }, no: { [interaction]: until }, busy, last, gifts: { day, n, items }, lies, strikes, sad, dates, dated, fought, call, said }
 * S.social.town = { date, plan, invite, wedding, rumours: [], ties: { 'a|b': n }, news: [], day }
 *
 * Whatever touches or binds (a kiss, a proposal...) is `firm`: she decides by what she feels, never by the roll of a die,
 * and after a no the question can't be put again for a while. Asking harder never turns a no into a yes.
 */
import { DAY, alive, chance, clamp, day, distance, emit, hour, note, pick, rand } from '../state.js';
import { ITEMS } from '../data/items.js';
import { PLACES } from '../data/maps.js';
import { PEOPLE, TRAITS } from '../data/people.js';
import { QUESTS } from '../data/quests.js';
import { BY_TRAIT, FADE, OWN, SHARED, TASTES, YOU } from '../data/talk.js';
import { gather, questState, sendOff, take } from '../world.js';
import { addMoodlet, feed, gainLife, happen, mood, placeOf, scheduled, skillLevel } from './life.js';

const FEMALE = id => PEOPLE[id].female;
const traits = id => PEOPLE[id].traits.map(t => TRAITS[t]);
const his = S => (S.life.traits ?? []).map(t => TRAITS[t]);
const product = (list, read) => list.reduce((v, t) => v * (read(t) ?? 1), 1);
const sum = (list, read) => list.reduce((v, t) => v + (read(t) ?? 0), 0);
const bound = r => r.tie === 'steady' || r.tie === 'engaged' || r.tie === 'married';
const ids = Object.keys(PEOPLE);
const pair = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** She lives with him now. */
export const isMarried = S => ids.some(id => S.social[id]?.tie === 'married');
const wifeOf = S => ids.find(id => S.social[id]?.tie === 'married' || S.social[id]?.tie === 'engaged');

export function newSocial() {
  const ties = {};
  for (const id of ids) for (const other of PEOPLE[id].friends) ties[pair(id, other)] = 60;
  const social = { town: { date: null, plan: null, invite: null, wedding: null, rumours: [], ties, news: [], day: 1 } };
  for (const id of ids) social[id] = {
    met: false, friend: 0, love: 0, tie: null, since: 0, feel: 0, known: [], tastes: [], loved: [], hated: [], memories: [], stale: {}, no: {}, busy: 0, last: 0,
    gifts: { day: 0, n: 0, items: {} }, lies: 0, strikes: 0, sad: 0, dates: 0, dated: 0, fought: { day: 0, n: 0 }, call: 0, said: '',
  };
  return social;
}

/* ---------------------------------------------------------------- Where things stand */

export const STAGES = {
  stranger: 'Stranger', acquaintance: 'Acquaintance', friend: 'Friend', goodfriend: 'Good friend', bestfriend: 'Best friend', crush: 'Crush', sweetheart: 'Sweetheart', fiancee: 'Fiancée', wife: 'Wife', rival: 'Rival', enemy: 'Enemy', ex: 'Ex',
};
const TIED = { married: 'wife', engaged: 'fiancee', steady: 'sweetheart' };

function stageOf(id, r) {
  if (TIED[r.tie]) return TIED[r.tie];
  if (r.friend <= -60) return 'enemy';
  if (r.friend <= -25) return 'rival';
  if (r.tie === 'ex') return 'ex';
  if (r.love >= 30) return 'crush';
  return r.friend >= 80 ? 'bestfriend' : r.friend >= 50 ? 'goodfriend' : r.friend >= 25 ? 'friend' : r.met ? 'acquaintance' : 'stranger';
}

/** What the page may show about someone. */
export function relation(S, id) {
  const r = S.social[id];
  return { friend: r.friend, love: r.love, stage: stageOf(id, r), known: r.known, memories: r.memories, met: r.met, tie: r.tie, tastes: r.tastes, hated: r.hated, loved: r.loved, feel: r.feel, dates: r.dates };
}

function remember(S, id, what, text) {
  const { memories } = S.social[id];
  memories.unshift({ what, day: day(S), text });
  memories.length = Math.min(memories.length, 14);
}
function tell(S, text) {
  const { news } = S.social.town;
  news.unshift({ text, day: day(S) });
  news.length = Math.min(news.length, 12);
}

/** How fast people grow close: at this pace a kind man needs two to four weeks from hello to the wedding. */
const PACE = { friend: 0.4, love: 0.38 };

/** Changes friendship and love, and says so when the stage changes. Returns what really changed. */
function move(S, id, friend, love) {
  const r = S.social[id], before = stageOf(id, r), was = { friend: r.friend, love: r.love };
  if (friend > 0) friend *= PACE.friend * (1 - Math.max(0, r.friend) / 150) * product(traits(id), t => t.bond?.friend) * product(his(S), t => t.bond?.friend);
  if (love > 0) love *= PACE.love * (1 - r.love / 170) * product(traits(id), t => t.bond?.love) * product(his(S), t => t.bond?.love);
  r.friend = clamp(r.friend + friend, -100, 100);
  r.love = FEMALE(id) ? clamp(r.love + love, 0, 100) : 0;
  const now = stageOf(id, r), change = { friend: r.friend - was.friend, love: r.love - was.love };
  if (change.friend || change.love) emit(S, { t: 'rel', who: id, friend: change.friend, love: change.love });
  if (now !== before && !TIED[now] && !TIED[before] && now !== 'ex') {
    const better = r.friend + r.love > was.friend + was.love;
    if (!(now === 'acquaintance' && better)) note(S, now === 'crush' && better ? `${PEOPLE[id].name} has a crush on you.` : `${PEOPLE[id].name}: ${STAGES[now].toLowerCase()}.`, better ? (now === 'crush' ? 'love' : 'good') : 'bad');
    if (better && now !== 'acquaintance') {
      happen(S, 'stage', { who: id, stage: now });
      // A friend's friends take a kinder look at him.
      for (const other of ids) if (other !== id && (S.social.town.ties[pair(id, other)] ?? 0) >= 40 && S.social[other].met) S.social[other].friend = Math.min(100, S.social[other].friend + 2);
    }
  }
  return change;
}

/** How she is today: some days are better than others, and it is the same all day long. */
function feeling(S, id) {
  let h = day(S) * 7919;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  const t = hour(S), hours = sum(traits(id), x => (x.hours && (x.hours.from < x.hours.to ? t >= x.hours.from && t < x.hours.to : t >= x.hours.from || t < x.hours.to) ? x.hours.value : 0));
  return S.social[id].feel + ((h >>> 0) % 21) - 10 + sum(traits(id), x => x.cheer) * 0.5 + hours * 0.5;
}

/* ---------------------------------------------------------------- Words */

const fill = (S, text, vars) => text.replace(/\{(\w+)\}/g, (whole, key) => (key === 'name' ? S.player.name : vars?.[key] ?? whole));

/** A line for a situation: mostly the person's own words and those of their traits, sometimes anyone's. */
export function line(S, id, keys, vars) {
  keys = [keys].flat();
  const own = keys.flatMap(k => [...(OWN[id][k] ?? []), ...PEOPLE[id].traits.flatMap(t => BY_TRAIT[t]?.[k] ?? [])]), any = keys.flatMap(k => SHARED[k] ?? []);
  const pool = own.length && (!any.length || chance(S, 78)) ? own : any, r = S.social[id];
  let text = pick(S, pool);
  if (text === r.said && pool.length > 1) text = pool[(pool.indexOf(text) + 1) % pool.length];
  r.said = text;
  return fill(S, text, vars);
}
const say = (S, id, keys, vars) => emit(S, { t: 'say', who: id, text: line(S, id, keys, vars) });

/** Small talk depends on the hour as much as on the person. */
function smallTalk(S, id) {
  if (questFrom(S, id) && chance(S, 30)) return line(S, id, 'quest');
  const t = hour(S);
  if ((t >= 21 || t < 4) && chance(S, 35)) return line(S, id, 'night');
  if (t >= 4 && t < 9 && chance(S, 25)) return line(S, id, 'morning');
  return line(S, id, chance(S, 18) ? 'weather' : 'chat');
}
const questFrom = (S, id) => Object.values(QUESTS).some(q => q.giver === id && questState(S, q.id) === 'open');

function greeting(S, id) {
  const stage = stageOf(id, S.social[id]);
  if (stage === 'wife' && S.player.map === 'home') return line(S, id, 'home');
  if (['rival', 'enemy', 'ex'].includes(stage) || S.social[id].feel < -25) return line(S, id, 'helloCold');
  if (['crush', 'sweetheart', 'fiancee', 'wife'].includes(stage)) return line(S, id, 'helloLove');
  return questFrom(S, id) && chance(S, 30) ? line(S, id, 'quest') : line(S, id, 'hello');
}

/* ---------------------------------------------------------------- What can be said and done */

/**
 * ease: chance in percent before anything else counts; or firm: { love, friend } she needs to feel to say yes (S, id, r => more).
 * friend, love, feel: [when it goes well, when it doesn't]. as: which of a trait's likings it touches. need: when it unlocks.
 * yes, no: situations in talk.js. score: what it is worth on a date. rest: hours until it is fresh again.
 * wait: hours before he may ask again after a no.
 */
const I = (group, id, name, def) => [id, { id, name, group, rest: 6, ...def }];
export const INTERACTIONS = Object.fromEntries([
  I('friendly', 'greet', 'Say hello', { ease: 96, friend: [2, 0], as: ['friendly'], rest: 5, score: 1, reply: greeting }),
  I('friendly', 'chat', 'Small talk', { ease: 82, friend: [3, -1], as: ['friendly'], no: 'busy', rest: 3, reply: smallTalk }),
  I('friendly', 'ask-day', 'Ask about their day', { ease: 88, friend: [3, 0], as: ['friendly'], yes: 'day', no: 'busy', rest: 12 }),
  I('friendly', 'ask-work', 'Ask about work', { ease: 86, friend: [3, 0], as: ['friendly'], yes: 'work', no: 'busy', rest: 16 }),
  I('friendly', 'ask-likes', 'Ask what they like', { ease: 85, friend: [3, 0], as: ['friendly'], no: 'knowNo', rest: 10, reply: learnTaste }),
  I('friendly', 'get-to-know', 'Get to know them', { ease: 78, friend: [4, 0], as: ['friendly', 'deep'], no: 'knowNo', rest: 8, reply: learnTrait }),
  I('friendly', 'compliment', 'Pay a compliment', { ease: 74, friend: [4, -1], love: [0.5, 0], as: ['friendly', 'praise'], yes: 'praised', no: 'praisedNo', rest: 9 }),
  I('friendly', 'listen', 'Listen to their troubles', { ease: 72, need: { friend: 20 }, friend: [6, -1], love: [1, 0], feel: [10, 0], as: ['deep'], yes: 'listenYes', no: 'listenNo', rest: 14 }),
  I('friendly', 'story', 'Tell a story from the road', { ease: 66, friend: [4, -1], as: ['friendly', 'bold'], yes: 'storyYes', no: 'storyNo', rest: 9, fun: 3 }),
  I('friendly', 'ask-past', 'Ask about their past', { ease: 80, need: { friend: 18 }, friend: [6, -1], love: [1, 0], as: ['deep'], yes: 'past', no: 'knowNo', rest: 20 }),
  I('friendly', 'passion', 'Ask what they love most', { ease: 82, need: { friend: 12 }, friend: [5, 0], love: [1, 0], as: ['deep'], no: 'knowNo', rest: 20, reply: learnLove }),
  I('friendly', 'advice', 'Ask for advice', { ease: 85, need: { friend: 15 }, friend: [4, 0], as: ['deep', 'praise'], yes: 'advice', no: 'adviceNo', rest: 16, after: (S, id, ok) => ok && gainLife(S, 'charisma', 12) }),
  I('friendly', 'gossip', 'Ask for news', { ease: 80, need: { friend: 6 }, friend: [2, -1], as: ['friendly'], no: 'gossipNo', rest: 8, reply: gossip }),
  I('friendly', 'encourage', 'Cheer them up', { ease: 76, friend: [4, -1], love: [0.5, 0], feel: [14, 0], as: ['friendly'], yes: 'cheerYes', no: 'cheerNo', rest: 10 }),
  I('friendly', 'secret', 'Share a secret', { ease: 78, need: { friend: 45 }, friend: [8, -2], love: [1.5, 0], as: ['deep'], yes: 'secretYes', no: 'secretNo', rest: 48 }),
  I('friendly', 'hug', 'Give a hug', { need: { friend: 32 }, firm: { friend: 40 }, wait: 12, friend: [5, -1], love: [1, 0], feel: [6, 0], as: ['friendly'], yes: 'hugYes', no: 'hugNo', rest: 10, emote: 'heart' }),
  I('friendly', 'swear-friendship', 'Swear friendship', { need: { friend: 72 }, firm: { friend: 78 }, wait: 48, friend: [10, -1], as: ['deep'], yes: ['best', 'bestYes'], no: 'bestNo', rest: 24 * 30, after(S, id, ok) { if (ok) { remember(S, id, 'friends', 'You swore to be friends for good.'); addMoodlet(S, 'sworn', 'Friends for good', 18, DAY, `${PEOPLE[id].name} said it out loud too`); } } }),

  I('funny', 'joke', 'Tell a joke', { ease: 60, friend: [5, -2], as: ['funny'], yes: 'jokeYes', no: 'jokeNo', rest: 7, fun: 5 }),
  I('funny', 'tease', 'Tease a little', { ease: 58, need: { friend: 15 }, friend: [5, -3], love: [1, 0], as: ['funny', 'bold'], yes: 'teaseYes', no: 'teaseNo', rest: 8, fun: 4 }),
  I('funny', 'impression', 'Do the mayor', { ease: 58, need: { friend: 10 }, friend: [5, -2], as: ['funny'], yes: 'impressionYes', no: 'impressionNo', rest: 14, fun: 5 }),
  I('funny', 'tall-tale', 'Tell a tall tale', { ease: 60, friend: [4, -2], as: ['funny', 'bold'], yes: ['storyYes', 'jokeYes'], no: 'storyNo', rest: 10, fun: 4 }),
  I('funny', 'prank', 'Play a small prank', { ease: 44, need: { friend: 25 }, friend: [7, -6], feel: [0, -8], as: ['funny', 'bold'], yes: 'prankYes', no: 'prankNo', rest: 20, fun: 8 }),
  I('funny', 'silly-song', 'Sing a silly song', { ease: 55, need: { friend: 8 }, friend: [5, -2], as: ['funny'], yes: 'songYes', no: 'songNo', rest: 12, fun: 6, after: S => gainLife(S, 'music', 3) }),

  I('romantic', 'flirt', 'Flirt', { ease: 54, need: { friend: 6 }, friend: [1, -2], love: [5, -1], as: ['romantic'], yes: 'flirtYes', no: 'flirtNo', rest: 6 }),
  I('romantic', 'admire', 'Say how lovely she looks', { ease: 56, need: { friend: 6 }, friend: [1, -1], love: [4.5, -1], as: ['romantic', 'praise'], yes: 'looksYes', no: 'looksNo', rest: 9 }),
  I('romantic', 'sweet', 'Say something from the heart', { ease: 56, need: { love: 8 }, friend: [2, 0], love: [5.5, -1], as: ['romantic', 'deep'], yes: 'sweetYes', no: 'sweetNo', rest: 12 }),
  I('romantic', 'gaze', 'Hold her gaze', { ease: 58, need: { love: 12 }, love: [4, -1], as: ['romantic'], yes: 'gazeYes', no: 'gazeNo', rest: 10, emote: 'blush' }),
  I('romantic', 'kiss-hand', 'Kiss her hand', { need: { love: 14 }, firm: { love: 18 }, wait: 12, love: [4.5, -2], as: ['romantic'], yes: 'handkissYes', no: 'handkissNo', rest: 14, emote: 'blush' }),
  I('romantic', 'hold-hands', 'Hold hands', { need: { love: 16 }, firm: { love: 22 }, wait: 10, friend: [1, 0], love: [5, -2], as: ['romantic', 'touch'], yes: 'handYes', no: 'handNo', rest: 8 }),
  I('romantic', 'dance', 'Ask her to dance', { ease: 62, need: { love: 12 }, wait: 8, friend: [2, 0], love: [5.5, -1], as: ['romantic', 'bold'], yes: 'danceYes', no: 'danceNo', rest: 12, fun: 8, emote: 'music' }),
  I('romantic', 'serenade', 'Sing for her', { ease: 60, need: { love: 12, music: 3 }, friend: [2, 0], love: [7, -2], as: ['romantic', 'bold'], yes: 'serenadeYes', no: 'serenadeNo', rest: 24, emote: 'music', after: S => gainLife(S, 'music', 8) }),
  I('romantic', 'kiss', 'Kiss her', { need: { love: 28 }, firm: { love: 38 }, wait: 12, friend: [1, -1], love: [7, -3], as: ['romantic', 'touch'], yes: ['kiss', 'kissYes'], no: 'kissNo', rest: 7, emote: 'heart', after: firstKiss }),
  I('romantic', 'cuddle', 'Sit close together', { need: { love: 34 }, firm: { love: 45 }, wait: 12, friend: [2, 0], love: [6, -2], as: ['romantic', 'touch'], yes: 'cuddleYes', no: 'cuddleNo', rest: 10, fun: 6, emote: 'heart' }),
  I('romantic', 'say-love', 'Tell her you love her', { need: { love: 45 }, firm: { love: 58, friend: 30 }, wait: 24, love: [8, -2], as: ['romantic', 'deep'], yes: 'loveYes', no: 'loveNo', rest: 20, emote: 'heart' }),
  I('romantic', 'stay-night', 'Spend the night together', { need: { love: 60, tie: ['steady', 'engaged', 'married'], late: true }, firm: { love: 72, friend: 40 }, wait: 20, friend: [2, 0], love: [8, -1], as: ['romantic', 'touch'], yes: 'stayYes', no: 'stayNo', rest: 20, emote: 'heart', after: fade }),

  I('special', 'plan-date', 'Ask her out for tomorrow at 19:00', { ease: 62, need: { friend: 12, love: 6, date: 'free' }, wait: 12, friend: [2, -1], love: [3, 0], as: ['romantic'], yes: 'planYes', no: 'dateNo', rest: 12, after: planDate }),
  I('special', 'accept-invite', 'Say yes to her invitation', { ease: 100, need: { invited: true }, friend: [3, 0], love: [4, 0], yes: 'inviteYes', no: 'dateNo', rest: 0, after: acceptInvite }),
  I('special', 'share-meal', 'Share a plate', { ease: 78, need: { onDate: true }, friend: [3, -1], love: [4, 0], as: ['friendly'], yes: 'mealYes', no: 'mealNo', rest: 6, score: 9, after: (S, id, ok) => ok && feed(S, 'hunger', 18) }),
  I('special', 'toast', 'Raise a glass', { ease: 78, need: { onDate: true }, friend: [3, -1], love: [3, 0], as: ['friendly', 'bold'], yes: 'toastYes', no: 'toastNo', rest: 6, score: 8, fun: 6 }),
  I('special', 'stars', 'Look at the stars', { ease: 74, need: { onDate: true, dark: true }, friend: [2, 0], love: [6, 0], as: ['romantic', 'deep'], yes: 'starsYes', no: 'starsNo', rest: 6, score: 12, emote: 'star' }),
  I('special', 'end-date', 'End the date', { ease: 100, need: { onDate: true }, friend: [0, 0], rest: 0, score: 0, reply: (S, id) => endDate(S, id) }),
  I('special', 'go-steady', 'Ask her to be your sweetheart', { need: { love: 45, tie: [null] }, firm: { love: 52, friend: 35, dates: 1 }, wait: 36, friend: [3, -1], love: [8, -3], as: ['romantic', 'deep'], yes: ['steady', 'steadyYes'], no: 'steadyNo', rest: 24, emote: 'heart', after: goSteady }),
  I('special', 'propose', 'Propose with the ring', { need: { tie: ['steady'], item: 'promise-ring', single: true }, firm: { love: 80, friend: 55, days: 4 }, wait: 72, friend: [5, -2], love: [12, -4], as: ['romantic'], yes: 'proposeYes', no: 'proposeNo', rest: 24, emote: 'heart', after: engage }),
  I('special', 'plan-wedding', 'Set the wedding: tomorrow at 15:00', { ease: 100, need: { tie: ['engaged'], noWedding: true }, friend: [2, 0], love: [2, 0], yes: 'weddingPlan', rest: 0, after: planWedding }),
  I('special', 'wed', 'Say "I do"', { ease: 100, need: { atAltar: true }, friend: [10, 0], love: [15, 0], yes: 'vow', rest: 0, emote: 'heart', after: marry }),
  I('special', 'apologise', 'Apologise', { ease: 58, friend: [5, -1], feel: [25, 3], as: ['sorry'], yes: 'sorry', no: 'sorryNo', rest: 10, after: madeUp }),
  I('special', 'make-up', 'Ask for a second chance', { need: { tie: ['ex'], apart: 2 }, firm: { friend: 5 }, wait: 48, friend: [4, -2], love: [4, 0], feel: [15, 0], as: ['deep'], yes: 'makeupYes', no: 'makeupNo', rest: 24, after(S, id, ok) { if (ok) { Object.assign(S.social[id], { tie: null, strikes: 0, sad: 0 }); remember(S, id, 'second-chance', 'You two decided to try again, slowly.'); } } }),
  I('special', 'join-party', 'Ask them to come along', { need: { joins: true }, firm: {}, wait: 6, friend: [2, 0], yes: 'joinYes', no: 'joinNo', rest: 0, after(S, id, ok) { if (ok) { S.party.push(id); gather(S, id); } } }),
  I('special', 'leave-party', 'Part ways for now', { ease: 100, need: { inParty: true }, friend: [0, 0], yes: 'leave', rest: 0 }),

  I('mean', 'insult', 'Insult', { mean: true, friend: [-12, -12], love: [-9, -9], feel: [-25, -25], as: ['mean'], no: 'hurt', rest: 0, emote: 'anger' }),
  I('mean', 'mock', 'Mock', { mean: true, friend: [-9, -9], love: [-8, -8], feel: [-20, -20], as: ['mean'], no: 'mockNo', rest: 0, emote: 'anger' }),
  I('mean', 'argue', 'Pick a quarrel', { mean: true, friend: [-7, -7], love: [-4, -4], feel: [-18, -18], as: ['mean'], no: 'argue', rest: 0, emote: 'anger' }),
  I('mean', 'threaten', 'Threaten', { mean: true, friend: [-16, -16], love: [-20, -20], feel: [-35, -35], as: ['mean'], no: 'threatNo', rest: 0, emote: 'anger' }),
  I('mean', 'lie', 'Boast with a lie', { ease: 60, friend: [6, -8], love: [1, -3], feel: [0, -12], as: ['lie'], yes: 'lieYes', no: 'lieNo', rest: 12, after: lied }),
  I('mean', 'break-up', 'Break up', { mean: true, need: { tie: ['steady', 'engaged', 'married'] }, friend: [-15, -15], love: [-12, -12], feel: [-40, -40], as: ['mean'], no: 'breakup', rest: 0, emote: 'broken', after: (S, id) => part(S, id, true) }),
]);

/** Where one can go together. `suits` and `dull` are traits; `from`, `to` the hours it makes sense. */
export const SPOTS = {
  dinner: { name: 'Dinner at the tavern', say: 'dinner at the tavern', place: 'tavern-table3', suits: ['foodie', 'outgoing', 'night-owl', 'generous'], dull: ['shy', 'frugal'], from: 11, to: 23 },
  pond: { name: 'The bench by the pond', say: 'the bench by the pond', place: 'park-bench1', suits: ['romantic', 'patient', 'outdoorsy', 'angler', 'shy', 'animal-friend'], dull: ['ambitious'], from: 6, to: 24 },
  square: { name: 'A stroll round the square', say: 'a stroll round the square', place: 'square-fountain', suits: ['outgoing', 'cheerful', 'flirty', 'proud'], dull: ['guarded', 'shy'], from: 7, to: 23 },
  library: { name: 'The window table at the library', say: 'the window table at the library', place: 'library-table2', suits: ['bookworm', 'curious', 'shy', 'serious', 'homebody'], dull: ['messy', 'hot-headed'], from: 8, to: 22 },
  baths: { name: 'The warm pool at the bathhouse', say: 'the warm pool at the bathhouse', place: 'bath-pool1', suits: ['neat', 'easygoing', 'flirty', 'lazy'], dull: ['devout', 'cautious'], from: 10, to: 23 },
  training: { name: 'A friendly match in the yard', say: 'a friendly match in the training yard', place: 'training-yard', suits: ['brave', 'competitive', 'hot-headed', 'hardworking', 'ambitious'], dull: ['lazy', 'neat'], from: 6, to: 21 },
  supper: { name: 'Supper at your cottage', say: 'supper at your cottage', place: 'home-guest1', suits: ['homebody', 'foodie', 'humble', 'loyal', 'handy', 'guarded'], dull: ['free-spirit'], from: 16, to: 24, love: 30 },
  glade: { name: 'The folk fire in Fernhollow', say: 'the folk fire', place: 'glade-fire', suits: ['musical', 'free-spirit', 'outdoorsy', 'witty', 'messy'], dull: ['neat'], from: 0, to: 24 },
  cove: { name: 'The singing rocks', say: 'the singing rocks', place: 'cove-rocks', suits: ['romantic', 'curious', 'musical', 'shy', 'angler'], dull: ['cautious'], from: 0, to: 24 },
  oasis: { name: 'The edge of the oasis pool', say: 'the edge of the pool', place: 'oasis-pool', suits: ['flirty', 'cheerful', 'night-owl', 'generous', 'proud'], dull: ['shy'], from: 0, to: 24 },
  hearth: { name: 'The lodge hearth', say: 'the hearth, with something warm', place: 'lodge-hearth', suits: ['loyal', 'patient', 'foodie', 'gloomy', 'brave'], dull: ['free-spirit'], from: 0, to: 24 },
  marsh: { name: 'The porch of the marsh hut', say: 'the porch, with the frogs', place: 'marsh-hut', suits: ['grumpy', 'witty', 'honest', 'night-owl', 'bookworm'], dull: ['cheerful'], from: 0, to: 24 },
};
const TOWN = new Set(['hollowmere', 'home', 'tavern', 'chapel', 'guildhall', 'smithy', 'store', 'library', 'bathhouse']);
for (const [id, spot] of Object.entries(SPOTS)) INTERACTIONS[`date:${id}`] = {
  id: `date:${id}`, name: spot.name, group: 'special', spot: id, ease: 58, need: { friend: 12, love: Math.max(5, spot.love ?? 0), date: 'now' }, wait: 8, friend: [2, -1], love: [2, 0], as: ['romantic'], yes: 'dateYes', no: 'dateNo', rest: 0,
  after: (S, who, ok) => ok && startDate(S, who, id),
};

/* ---------------------------------------------------------------- May he, and will she */

const onDate = (S, id) => S.social.town.date?.who === id && !!S.social.town.date.since;
/** Asking her to the pond after she said no to the tavern is the same question. */
const askedAs = def => (def.spot || def.id === 'plan-date' ? 'date' : def.id);
const near = 22; // locked things show up in the menu this many points early, with the reason

/** null if it is open; { why } if it may be shown closed; { hide: true } if it makes no sense to show it. */
function closed(S, id, def) {
  const r = S.social[id], n = def.need ?? {}, { town } = S.social, name = PEOPLE[id].name, hide = { hide: true };
  if ((def.group === 'romantic' || def.as?.includes('romantic') || n.tie || n.date || n.atAltar || n.invited || n.onDate) && !FEMALE(id)) return hide;
  if (def.id === 'greet') return null;
  if (!r.met) return hide;
  if (n.tie && !n.tie.includes(r.tie)) return hide;
  if (n.inParty && !S.party.includes(id)) return hide;
  if (n.onDate && !onDate(S, id)) return hide;
  if (n.invited && !(town.invite?.who === id && town.invite.until > S.clock)) return hide;
  if (n.atAltar && !(town.wedding?.who === id && S.clock >= town.wedding.at - 30 && S.player.map === 'chapel' && S.people[id].map === 'chapel')) return hide;
  if (n.noWedding && town.wedding) return hide;
  if (n.joins && (!PEOPLE[id].joins || S.party.includes(id))) return hide;
  if (r.tie === 'ex' && (def.group === 'romantic' || n.date)) return hide;
  const spot = SPOTS[def.spot], there = spot && PLACES[spot.place].map, here = S.people[id].map;
  if (spot && ((there !== here && !(TOWN.has(there) && TOWN.has(here))) || n.friend > r.friend || n.love > r.love)) return hide;
  if (n.friend > r.friend) return n.friend - r.friend > near ? hide : { why: `You need to be better friends (${n.friend})` };
  if (n.love > r.love) return n.love - r.love > near ? hide : { why: `She does not feel that close to you yet (${n.love})` };
  if (def.id === 'swear-friendship' && r.memories.some(m => m.what === 'friends')) return hide;
  if (n.music && skillLevel(S, 'music') < n.music) return { why: `Needs Music level ${n.music}` };
  if (n.late && hour(S) < 19 && hour(S) > 4) return { why: 'Not before evening' };
  if (n.dark && hour(S) < 19 && hour(S) > 5) return { why: 'Not before dark' };
  if (n.item && !S.bag[n.item]) return { why: `You need a ${ITEMS[n.item].name}` };
  if (n.single && wifeOf(S)) return { why: `You are promised to ${PEOPLE[wifeOf(S)].name}` };
  if (n.apart && day(S) - r.since < n.apart) return { why: 'Give it a few days first' };
  if (n.joins && S.party.length >= 2) return { why: 'Two companions are as many as you can lead' };
  if (n.date) {
    if (town.date || (n.date === 'free' && town.plan)) return { why: 'You have a date already' };
    if (r.dated === day(S) && n.date === 'now') return { why: 'You have been out together today' };
  }
  if (spot) {
    if (S.party.includes(id)) return { why: 'Not in the middle of an adventure' };
    if (hour(S) < spot.from || hour(S) >= spot.to - 1) return { why: 'Not at this hour' };
  }
  if ((r.no[askedAs(def)] ?? 0) > S.clock) return { why: `${name} said no. Give it time` };
  return null;
}

/** "Cheer them up" said of one woman or one man. */
const named = (id, text) => text.replace(/\b(they|them|their)\b (like|love)?/g, (_, word, verb) => ({ they: ['he', 'she'], them: ['him', 'her'], their: ['his', 'her'] })[word][+FEMALE(id)] + (verb ? ` ${verb}s` : ' ')).trim();
export function socialOptions(S, id) {
  const asleep = S.people[id].act === 'sleep', list = [];
  for (const def of Object.values(INTERACTIONS)) {
    const shut = closed(S, id, def);
    if (shut?.hide) continue;
    list.push({ id: def.id, name: named(id, def.name), group: def.group, ok: !shut && !asleep, why: asleep ? `${PEOPLE[id].name} is asleep` : shut?.why ?? null });
  }
  return list;
}

/** What her traits make of it, and what his do for it. */
const liking = (S, id, as = []) => sum(as, tag => sum(traits(id), t => t.takes?.[tag]) + sum(his(S), t => t.gives?.[tag]));

/** For what touches or binds: what she feels, set against what it takes her to say yes. No luck in it. */
function wants(S, id, def) {
  const r = S.social[id], f = def.firm;
  if (def.id === 'join-party') {
    const gap = Math.max(0, PEOPLE[id].lv - S.player.lv - 10);
    return r.friend >= Math.min(60, 25 + gap * 0.6) && r.feel > -15 && alive(S.people[id]);
  }
  const warmth = liking(S, id, def.as) * 0.4;
  if (r.feel < -12 || r.strikes >= 2) return false;
  if (f.dates && r.dates < f.dates) return false;
  if (f.days && day(S) - r.since < f.days) return false;
  if (f.friend && r.friend < f.friend) return false;
  if (def.spot && wifeOf(S) && wifeOf(S) !== id) return false;
  return !f.love || r.love + warmth >= f.love;
}

function odds(S, id, def) {
  const r = S.social[id], romantic = def.as?.includes('romantic'), n = r.stale[def.id]?.until > S.clock ? r.stale[def.id].n : 0;
  let p = def.ease + liking(S, id, def.as) + 1.5 * (skillLevel(S, 'charisma') - 1) + feeling(S, id) * 0.5 + mood(S).value / 10 - 20 * n;
  p += romantic ? r.love * 0.4 : r.friend * 0.25;
  if (S.life.needs.hygiene < 20) p -= 15 * product(traits(id), t => t.dirt);
  // Most women think twice about somebody else's man.
  if (romantic && wifeOf(S) && wifeOf(S) !== id) p -= 30 * product(traits(id), t => t.jealous);
  if (def.id === 'apologise') { p += 10 - r.strikes * 8; if (skillLevel(S, 'charisma') >= 10) p = 100; }
  return clamp(p, 3, 97);
}

/* ---------------------------------------------------------------- Doing it */

const EACH = 18; // minutes of her patience one exchange takes; ten in a row and she has other things to do

/** One exchange. Returns what was said and what it changed. */
export function interact(S, id, what) {
  const def = INTERACTIONS[what], r = S.social[id], person = PEOPLE[id];
  const nothing = why => ({ you: '', reply: why, accepted: false, friend: 0, love: 0 });
  if (!def) return nothing('...');
  if (S.people[id].act === 'sleep') return nothing(`${person.name} is asleep.`);
  const shut = closed(S, id, def);
  if (shut) return nothing(shut.why ? `${shut.why}.` : `${person.name} looks at you, puzzled.`);

  const spot = SPOTS[def.spot] ?? SPOTS[favourite(S, id)], vars = { place: capital(spot.say), other: '' };
  const first = !r.met, waited = r.call > S.clock;
  r.met = true;
  r.call = 0;
  const you = fill(S, pick(S, YOU[first ? 'introduce' : def.spot ? 'ask-date' : what] ?? YOU.chat), { place: capital(spot.say.replace('your', 'my')) });

  // Too much at once: nobody can be talked into liking you in one afternoon.
  r.busy = Math.max(r.busy, S.clock) + EACH;
  const long = (r.busy - S.clock) / EACH, dating = onDate(S, id);
  if (long > (dating ? 26 : 11) && ['friendly', 'funny', 'romantic'].includes(def.group)) return { you, reply: line(S, id, 'busy'), accepted: false, ...move(S, id, -0.5, 0) };

  const stale = r.stale[what]?.until > S.clock ? r.stale[what].n : 0, ok = def.mean ? false : def.firm ? wants(S, id, def) : def.ease >= 100 || chance(S, odds(S, id, def));
  const slower = def.group === 'funny' && skillLevel(S, 'charisma') >= 7 ? 0.5 : 1;
  if (def.rest) r.stale[what] = { n: stale + 1, until: S.clock + def.rest * 60 * product(traits(id), t => t.stale) * slower };
  if (!ok && def.wait) r.no[askedAs(def)] = S.clock + def.wait * 60;

  const i = ok ? 0 : 1, worn = ok ? 0.5 ** stale : 1, soft = def.mean ? product(traits(id), t => (t.id === 'easygoing' ? 0.6 : t.id === 'hot-headed' || t.id === 'proud' ? 1.25 : 1)) : 1;
  const change = move(S, id, ((def.friend?.[i] ?? 0) * worn + (waited ? 2 : 0) + (first && ok ? 3 + (skillLevel(S, 'charisma') >= 3 ? 8 : 0) : 0)) * soft, (def.love?.[i] ?? 0) * worn * soft);
  if (def.feel) r.feel = clamp(r.feel + def.feel[i] * worn * soft, -60, 60);
  r.last = S.clock;

  let reply = ok && first ? line(S, id, 'meet') : null;
  if (!reply && !ok && stale >= 1 && !def.mean && !def.firm && SHARED.stale) reply = line(S, id, 'stale');
  if (!reply && what === 'apologise' && r.feel >= 25 && r.friend >= 0 && !r.strikes) reply = line(S, id, 'sorryWhat');
  if (!reply && ok && def.reply) reply = def.reply(S, id);
  if (!reply && ok && dating && ['friendly', 'romantic'].includes(def.group) && !def.firm && chance(S, 25)) reply = line(S, id, 'date');
  reply ??= line(S, id, ok ? def.yes ?? 'chat' : def.no ?? 'busy', vars);

  if (dating && S.social.town.date) {
    const d = S.social.town.date;
    d.n++;
    d.score += ok ? (def.score ?? { friendly: 4, funny: 6, romantic: 8, special: 5, mean: 0 }[def.group]) * worn : def.mean ? -30 : -6;
  }
  def.after?.(S, id, ok);

  feed(S, 'social', def.mean ? 0 : ok ? 5 : 2);
  if (def.fun && ok) feed(S, 'fun', def.fun);
  gainLife(S, 'charisma', ok ? 3 : 1.5);
  const face = ok ? def.emote ?? { funny: 'laugh', romantic: 'blush' }[def.group] : def.mean ? def.emote : def.firm ? 'sweat' : null;
  if (face) emit(S, { t: 'emote', who: id, e: face });
  if (first) happen(S, 'meet', { who: id });
  happen(S, 'talk', { who: id });
  if (ok && def.group === 'funny') happen(S, 'laugh', { who: id });
  if (ok && def.group === 'romantic') { happen(S, 'flirt', { who: id }); addMoodlet(S, 'butterflies', 'Butterflies', 8, 240, `${person.name} smiled at that`); }
  if (def.mean) offended(S, id, what);
  if (ok && (def.group === 'romantic' || def.spot || ['go-steady', 'propose', 'plan-date'].includes(what))) jealousy(S, id, def.as.includes('touch') ? 1.3 : 1);
  if (what === 'leave-party') leave(S, id);
  return { you, reply, accepted: ok, ...change };
}
const capital = text => text[0].toUpperCase() + text.slice(1);

/* ---------- What some of them do besides ---------- */

function learnTrait(S, id) {
  const r = S.social[id], hidden = PEOPLE[id].traits.filter(t => !r.known.includes(t));
  if (!hidden.length) return line(S, id, chance(S, 50) ? 'past' : 'passion');
  const trait = pick(S, hidden);
  r.known.push(trait);
  if (skillLevel(S, 'charisma') >= 5 && hidden.length > 1) r.known.push(pick(S, hidden.filter(t => t !== trait)));
  note(S, `You learned something about ${PEOPLE[id].name}: ${r.known.slice(skillLevel(S, 'charisma') >= 5 && hidden.length > 1 ? -2 : -1).map(t => TRAITS[t].name.toLowerCase()).join(', ')}.`, 'good');
  return fill(S, BY_TRAIT[trait].reveal[0]);
}
function learnTaste(S, id) {
  const r = S.social[id], { likes, hates } = PEOPLE[id], liked = likes.filter(t => !r.tastes.includes(t)), hated = hates.filter(t => !r.hated.includes(t));
  if (hated.length && (!liked.length || chance(S, 25))) { const tag = pick(S, hated); r.hated.push(tag); return capital(line(S, id, 'dislikes', { thing: TASTES[tag] })); }
  const tag = pick(S, liked.length ? liked : likes);
  if (liked.length) r.tastes.push(tag);
  return capital(line(S, id, 'likes', { thing: TASTES[tag] }));
}
function learnLove(S, id) {
  const r = S.social[id], item = PEOPLE[id].loves.find(i => !r.loved.includes(i));
  if (item) { r.loved.push(item); note(S, `${PEOPLE[id].name} would love this: ${ITEMS[item].name}.`, 'good'); }
  return line(S, id, 'passion');
}
function gossip(S, id) {
  const news = S.social.town.news.filter(n => !n.text.includes(PEOPLE[id].name));
  return news.length ? line(S, id, 'gossip', { news: `${pick(S, news).text}.` }) : line(S, id, 'gossipNone');
}
function firstKiss(S, id, ok) {
  if (!ok) return addMoodlet(S, 'rejected', 'She said no', -6, 180, 'It stings, and it is fair enough');
  if (!S.social[id].memories.some(m => m.what === 'kiss')) { remember(S, id, 'kiss', 'Your first kiss.'); addMoodlet(S, 'first-kiss', 'First kiss', 25, DAY, `${PEOPLE[id].name}, and nobody else in the world`); }
  happen(S, 'kiss', { who: id });
}
function fade(S, id, ok) {
  if (!ok) return;
  note(S, pick(S, FADE), 'love');
  if (!S.social[id].memories.some(m => m.what === 'night')) remember(S, id, 'night', 'A night you both keep to yourselves.');
  addMoodlet(S, 'together', 'Loved', 22, DAY, `He is not alone, and ${PEOPLE[id].name} is smiling about something`);
}
function madeUp(S, id, ok) {
  const r = S.social[id];
  if (!ok) return;
  r.strikes = Math.max(0, r.strikes - 1);
  if (r.memories[0]?.what === 'quarrel') remember(S, id, 'made-up', 'You apologised, and it was accepted.');
}
function lied(S, id, ok) {
  if (ok) S.social[id].lies++;
  else remember(S, id, 'lie', 'You were caught in a boast.');
}
/** Hard words are remembered, and close friends of the insulted hear of them. */
function offended(S, id, what) {
  if (what === 'break-up') return;
  const r = S.social[id];
  if (r.memories[0]?.what !== 'quarrel') remember(S, id, 'quarrel', `You had hard words (${INTERACTIONS[what].name.toLowerCase()}).`);
  addMoodlet(S, 'quarrel', 'Bad blood', -8, 240, `He quarrelled with ${PEOPLE[id].name}`);
  for (const other of ids) if (other !== id && (S.social.town.ties[pair(id, other)] ?? 0) >= 40 && S.social[other].met) S.social[other].friend = Math.max(-100, S.social[other].friend - 2);
  if (chance(S, 40)) tell(S, `${S.player.name} and ${PEOPLE[id].name} had words, and not the nice kind`);
  if (S.party.includes(id) && r.friend < 0) leave(S, id);
  if (bound(r) && r.love < 25) part(S, id, false);
}
function leave(S, id) {
  if (!S.party.includes(id)) return;
  S.party = S.party.filter(p => p !== id);
  sendOff(S, id);
}

/* ---------------------------------------------------------------- Gifts */

/** The items say what they are; these fill in what a person would see in them. */
const ALSO = {
  handmade: i => i.tags?.includes('craft'), cosy: i => ['cloth', 'warm', 'bath'].some(t => i.tags?.includes(t)) || ['lamp', 'rug', 'fireplace', 'bed'].includes(i.object), old: i => ['scholarly', 'creepy'].some(t => i.tags?.includes(t)) || /old|bone|grave/.test(i.id),
  shiny: i => i.tags?.includes('jewel') || /silver|shiny|star-dust|sun-scale|glass|brass/.test(i.id), trophy: i => /^trophy|fang|claw|tusk/.test(i.id), tool: i => /whetstone|iron-lump|coal|ore-|anvil/.test(i.id), meat: i => /meat|roast|skewers/.test(i.id),
  fire: i => /ember|fire|coal|lamp/.test(i.id), sea: i => /shell|sea|crab|pearl/.test(i.id), fish: i => /fish|char-supper|koi/.test(i.id), warm: i => /tea|soup|stew|scarf|pelt|fur/.test(i.id), music: i => i.object === 'instrument', flower: i => /moonbell|rose|daisy|plant-/.test(i.id) && !/soap/.test(i.id),
  book: i => i.object === 'bookcase', weapon: i => i.kind === 'ammo', funny: i => /odd|joke|statue-hop/.test(i.id),
};
export const tagsOf = item => [...new Set([...(ITEMS[item].tags ?? []), ...Object.keys(ALSO).filter(tag => ALSO[tag](ITEMS[item]))])];
/** 3 loved, 2 or 1 liked, 0 neither, -1 disliked. */
export function taste(id, item) {
  const { loves, likes, hates } = PEOPLE[id], tags = tagsOf(item);
  if (loves.includes(item)) return 3;
  const good = likes.filter(t => tags.includes(t)).length, bad = hates.filter(t => tags.includes(t)).length;
  return bad > good ? -1 : bad ? 0 : Math.min(2, good);
}

export function gift(S, id, item) {
  const r = S.social[id], it = ITEMS[item], none = reply => ({ you: '', reply, accepted: false, friend: 0, love: 0 });
  if (!it || !(S.bag[item] > 0)) return none('You have none.');
  if (S.people[id].act === 'sleep') return none(`${PEOPLE[id].name} is asleep.`);
  if (!r.met) return none('Say hello first.');
  const you = fill(S, pick(S, YOU.gift), { thing: it.name });
  if (item === 'promise-ring') return { ...none(line(S, id, FEMALE(id) ? 'giftRing' : 'giftRingFriend')), you };
  if (r.gifts.day !== day(S)) Object.assign(r.gifts, { day: day(S), n: 0 });
  if (r.gifts.n >= 2 && !onDate(S, id)) return { ...none(line(S, id, 'giftEnough')), you };
  take(S, item);
  const t = taste(id, item), again = day(S) - (r.gifts.items[item] ?? -99) < 5 ? 0.4 : 1, scale = (r.gifts.n ? 0.5 : 1) * again * product(his(S), x => x.gives?.gift);
  r.gifts.n++;
  r.gifts.items[item] = day(S);
  const [friend, love, key] = t === 3 ? [11, 8, 'giftLove'] : t > 0 ? [4 + 2 * t, 1 + 2 * t, 'giftLike'] : t === 0 ? [2, 0.5, 'giftMeh'] : [-4, -2, 'giftHate'];
  const change = move(S, id, friend * (t < 0 ? 1 : scale), (r.friend < 5 ? 0.3 : 1) * love * (t < 0 ? 1 : scale));
  if (t === 3 && !r.loved.includes(item)) r.loved.push(item);
  if (t > 0) r.feel = clamp(r.feel + 4 * t, -60, 60);
  if (t === 3 && again === 1) remember(S, id, 'gift', `You gave ${FEMALE(id) ? 'her' : 'him'} ${it.name}, a favourite.`);
  if (t < 0) remember(S, id, 'gift', `You gave ${FEMALE(id) ? 'her' : 'him'} ${it.name}. It was not a success.`);
  if (onDate(S, id)) S.social.town.date.score += t * 6;
  emit(S, { t: 'emote', who: id, e: t === 3 ? 'heart' : t > 0 ? 'star' : t < 0 ? 'sweat' : 'question' });
  happen(S, 'gift', { who: id, item, liked: t > 0 });
  if (t > 1 && FEMALE(id) && tagsOf(item).includes('romantic')) jealousy(S, id, 0.6);
  return { you, reply: line(S, id, key), accepted: t >= 0, ...change };
}

/* ---------------------------------------------------------------- Dates */

/** The place she would pick: what suits her best, near where she lives. */
function favourite(S, id) {
  const home = PLACES[PEOPLE[id].home].map, r = S.social[id];
  const fits = Object.keys(SPOTS).filter(s => { const at = PLACES[SPOTS[s].place].map; return (at === home || (TOWN.has(at) && TOWN.has(home))) && r.love >= (SPOTS[s].love ?? 0) && SPOTS[s].to >= 21; });
  const worth = s => PEOPLE[id].traits.filter(t => SPOTS[s].suits.includes(t)).length - 2 * PEOPLE[id].traits.filter(t => SPOTS[s].dull.includes(t)).length;
  return fits.sort((a, b) => worth(b) - worth(a))[0] ?? 'pond';
}

/** She sets off; the date begins when he is there too, and he has an hour and a half for it. */
function startDate(S, id, spot) {
  const at = SPOTS[spot], fit = PEOPLE[id].traits.filter(t => at.suits.includes(t)).length - PEOPLE[id].traits.filter(t => at.dull.includes(t)).length;
  S.social.town.date = { who: id, spot, place: at.place, since: null, by: S.clock + 90, until: 0, score: 10 + fit * 8 - (S.life.needs.hygiene < 35 ? 12 : 0), n: 0, away: 0 };
  S.social.town.invite = null;
  note(S, `A date with ${PEOPLE[id].name}: ${at.say}. Be there within the hour and a half.`, 'love');
  stepDate(S);
}
function planDate(S, id, ok) {
  if (!ok) return;
  const spot = favourite(S, id), at = (day(S) * DAY + 19 * 60) - 480; // the clock starts at 08:00 on day 1
  S.social.town.plan = { who: id, spot, place: SPOTS[spot].place, at, told: false };
  note(S, `Tomorrow at 19:00 with ${PEOPLE[id].name}: ${SPOTS[spot].say}.`, 'love');
}
function acceptInvite(S, id) {
  startDate(S, id, S.social.town.invite.spot);
}

function stepDate(S) {
  const { town } = S.social, d = town.date, plan = town.plan;
  if (plan && !d) {
    const name = PEOPLE[plan.who].name;
    if (!plan.told && S.clock >= plan.at - 60) { plan.told = true; note(S, `Your date with ${name} is in an hour: ${SPOTS[plan.spot].say}.`, 'love'); }
    if (S.clock > plan.at + 75) { town.plan = null; missed(S, plan.who); } else if (S.clock >= plan.at - 20 && S.player.map === PLACES[plan.place].map) { town.plan = null; startDate(S, plan.who, plan.spot); }
    return;
  }
  if (!d) return;
  const here = S.player.map === PLACES[d.place].map;
  if (!d.since) {
    if (here && distance(S.player, S.people[d.who]) < 9) { Object.assign(d, { since: S.clock, until: S.clock + 150 }); say(S, d.who, 'dateGreet'); } else if (S.clock > d.by) { town.date = null; missed(S, d.who); }
    return;
  }
  d.away = here ? 0 : d.away + 1;
  if (d.away === 1) note(S, `${PEOPLE[d.who].name} is still waiting for you.`, 'bad');
  if (d.away > 25) { d.score -= 40; note(S, `${PEOPLE[d.who].name} has gone home. You left in the middle of your date.`, 'bad'); endDate(S, d.who); } else if (S.clock >= d.until) say(S, d.who, endDate(S, d.who, true));
}

/** Adds it all up. Returns her goodbye (or, with `key`, the situation it belongs to). */
function endDate(S, id, key = false) {
  const { town } = S.social, d = town.date, r = S.social[id], name = PEOPLE[id].name;
  if (!d) return key ? 'dateFair' : line(S, id, 'dateFair');
  town.date = null;
  const score = clamp(Math.round(d.score), -100, 100), good = score >= 40;
  const [word, love, friend, how, tone] = score >= 75 ? ['unforgettable', 13, 6, 'dateGreat', 'love'] : good ? ['lovely', 8, 4, 'dateGood', 'love'] : score >= 12 ? ['so-so', 1, 1, 'dateFair', 'plain'] : ['a disaster', -6, -5, 'dateBad', 'bad'];
  move(S, id, friend, love);
  r.dated = day(S);
  r.dates += good ? 1 : 0;
  r.feel = clamp(r.feel + (good ? 15 : score < 12 ? -15 : 0), -60, 60);
  remember(S, id, 'date', `${capital(SPOTS[d.spot].say)}: ${word}.`);
  note(S, `Your date with ${name} was ${word}.`, tone);
  if (good) { addMoodlet(S, 'great-date', 'A lovely date', score >= 75 ? 25 : 15, DAY, `${name}, and ${SPOTS[d.spot].say}`); tell(S, `${S.player.name} and ${name} were seen together, and they were not in a hurry to go home`); }
  happen(S, 'date', { who: id, score });
  return key ? how : line(S, id, how);
}

function missed(S, id) {
  const r = S.social[id];
  move(S, id, -8, -10);
  r.feel = clamp(r.feel - 30, -60, 60);
  r.dated = day(S);
  remember(S, id, 'forgotten', 'You forgot your date.');
  note(S, `${PEOPLE[id].name} waited for you, and you never came.`, 'bad');
  addMoodlet(S, 'guilty', 'Guilty', -12, 600, `He let ${PEOPLE[id].name} down`);
  if (S.people[id].map === S.player.map) say(S, id, 'dateMissed');
}

/* ---------------------------------------------------------------- Going steady, marriage and the end of it */

function goSteady(S, id, ok) {
  if (!ok) return;
  Object.assign(S.social[id], { tie: 'steady', since: day(S), strikes: 0 });
  remember(S, id, 'steady', 'You became sweethearts.');
  note(S, `${PEOPLE[id].name} is your sweetheart.`, 'love');
  tell(S, `${S.player.name} and ${PEOPLE[id].name} are walking out together`);
  addMoodlet(S, 'steady', 'Taken', 20, DAY, `${PEOPLE[id].name} said yes`);
  happen(S, 'steady', { who: id });
}
function engage(S, id, ok) {
  const name = PEOPLE[id].name;
  if (!ok) { remember(S, id, 'refused', 'You proposed. She was not ready.'); addMoodlet(S, 'refused', 'Not yet', -12, 600, `${name} was kind about it, which almost made it worse`); return; }
  take(S, 'promise-ring');
  Object.assign(S.social[id], { tie: 'engaged', since: day(S) });
  remember(S, id, 'engaged', 'She said yes.');
  note(S, `You and ${name} are engaged! Set a day for the wedding.`, 'love');
  tell(S, `${name} is wearing a ring, and ${S.player.name} is walking into doors`);
  addMoodlet(S, 'engaged', 'She said yes', 35, 2 * DAY, `${name} is going to marry him`);
  happen(S, 'engaged', { who: id });
}
function planWedding(S, id) {
  const guests = ids.filter(o => o !== id && !S.party.includes(o) && TOWN.has(PLACES[PEOPLE[o].home].map) && (S.social[o].friend >= 20 || PEOPLE[id].friends.includes(o))).sort((a, b) => S.social[b].friend - S.social[a].friend).slice(0, 2);
  S.social.town.wedding = { who: id, at: day(S) * DAY + 15 * 60 - 480, guests, told: false };
  note(S, `The wedding is tomorrow at 15:00 in the chapel.`, 'love');
}
function marry(S, id) {
  const { town } = S.social, name = PEOPLE[id].name;
  Object.assign(S.social[id], { tie: 'married', since: day(S), strikes: 0, feel: 40 });
  town.wedding = null;
  for (const key of ['plan', 'date', 'invite']) if (town[key] && town[key].who !== id) town[key] = null;
  remember(S, id, 'wedding', 'You were married in the chapel.');
  note(S, `${id === 'elsbeth' ? 'The mayor' : 'Elsbeth'} rings the bell. You and ${name} are husband and wife, and she moves into your cottage.`, 'love');
  tell(S, `${S.player.name} and ${name} got married, and there was cake`);
  addMoodlet(S, 'newlywed', 'Newlywed', 45, 3 * DAY, `${name}, for good`);
  for (const o of ids) if (o !== id && bound(S.social[o])) part(S, o, false);
  crowd(S, 4);
  happen(S, 'married', { who: id });
}
/** Hours lost in the infirmary: whoever is waiting for him hears of it, and waits. */
export function putOff(S, minutes) {
  const { wedding, plan, date } = S.social.town;
  for (const [what, text] of [[wedding, 'wedding'], [plan, 'date']]) if (what && what.at < S.clock + 60) {
    what.at += minutes;
    note(S, `Your ${text} with ${PEOPLE[what.who].name} has been put off by three hours.`, 'love');
  }
  if (date && !date.since) date.by += minutes;
}
function stepWedding(S) {
  const w = S.social.town.wedding;
  if (!w) return;
  if (!w.told && S.clock >= w.at - 60) { w.told = true; note(S, `Your wedding to ${PEOPLE[w.who].name} is in an hour, in the chapel.`, 'love'); }
  if (S.clock <= w.at + 150) return;
  S.social.town.wedding = null;
  move(S, w.who, -30, -35);
  remember(S, w.who, 'jilted', 'You did not come to the wedding.');
  if (S.people[w.who].map === S.player.map) say(S, w.who, 'jilted');
  tell(S, `${PEOPLE[w.who].name} stood at the altar alone, and nobody has forgiven ${S.player.name} for it`);
  part(S, w.who, false);
}

/** The end of it, by his word or by hers. */
function part(S, id, byHim) {
  const r = S.social[id], name = PEOPLE[id].name, { town } = S.social;
  if (!bound(r)) return;
  Object.assign(r, { tie: 'ex', since: day(S), sad: S.clock + 2 * DAY, love: r.love * 0.5 });
  if (town.wedding?.who === id) town.wedding = null;
  if (town.plan?.who === id) town.plan = null;
  if (town.date?.who === id) town.date = null;
  if (!byHim) { r.feel = Math.min(r.feel, -30); if (S.people[id].map === S.player.map) say(S, id, 'leaving'); }
  leave(S, id);
  remember(S, id, 'parted', byHim ? 'You ended it.' : 'She ended it.');
  note(S, byHim ? `You and ${name} are no longer together.` : `${name} has left you.`, 'bad');
  tell(S, `it is over between ${S.player.name} and ${name}`);
  addMoodlet(S, 'heartbreak', 'Heartbroken', -30, 2 * DAY, `It is over with ${name}`);
  emit(S, { t: 'emote', who: id, e: 'broken' });
}

/* ---------------------------------------------------------------- Jealousy */

/** Whoever loves him minds, if she sees it or hears of it. */
function jealousy(S, id, weight) {
  const awake = ids.filter(o => o !== id && S.people[o].map === S.player.map && !S.people[o].hidden && S.people[o].act !== 'sleep' && distance(S.people[o], S.player) < 12);
  for (const other of ids) {
    const r = S.social[other];
    if (other === id || !FEMALE(other) || !(bound(r) || (r.love >= 45 && r.tie !== 'ex'))) continue;
    if (awake.includes(other)) hurtBy(S, other, id, weight);
    else if (!S.social.town.rumours.some(x => x.to === other) && chance(S, Math.min(45, sum(awake, o => (PEOPLE[o].traits.includes('outgoing') ? 12 : 5)))))
      S.social.town.rumours.push({ to: other, about: id, weight: weight * 0.8, at: S.clock + 120 + Math.floor(rand(S) * 900) });
  }
}
function hurtBy(S, id, rival, weight) {
  const r = S.social[id], minds = product(traits(id), t => t.jealous) * weight * (bound(r) ? 1 : 0.45), vars = { other: PEOPLE[rival].name };
  move(S, id, -5 * minds, -8 * minds);
  r.feel = clamp(r.feel - 22 * minds, -60, 60);
  if (bound(r)) r.strikes += minds;
  if (minds < 0.35) return;
  remember(S, id, 'jealous', `She found out about you and ${vars.other}.`);
  emit(S, { t: 'emote', who: id, e: minds > 1 ? 'anger' : 'broken' });
  if (S.people[id].map === S.player.map && !S.people[id].hidden) say(S, id, 'jealous', vars);
  else note(S, `${PEOPLE[id].name} has heard about you and ${vars.other}.`, 'bad');
  if (bound(r) && (r.strikes >= 3 || r.love < 25)) part(S, id, false);
}

/* ---------------------------------------------------------------- The town talks */

const PASTIMES = ['laughing about something', 'deep in conversation', 'sharing a pie', 'planning something, or so it looked'], QUARRELS = ['a teapot', 'whose turn it was', 'the right way to cut bread', 'a borrowed ladder', 'the mayor\'s last speech'];

/** Once an hour a few people who are in the same place get along, or don't. */
function townTalk(S) {
  const { ties } = S.social.town, awake = ids.filter(id => !S.party.includes(id) && scheduled(S, id).act !== 'sleep');
  for (let i = 0; i < 4 && awake.length > 1; i++) {
    const a = pick(S, awake), b = pick(S, awake.filter(o => o !== a && PLACES[scheduled(S, o).place].map === PLACES[scheduled(S, a).place].map));
    if (!b) continue;
    const [A, B] = [PEOPLE[a], PEOPLE[b]], key = pair(a, b), was = ties[key] ?? 0;
    const match = A.likes.filter(t => B.likes.includes(t)).length * 2 + A.traits.filter(t => B.traits.includes(t)).length * 3 - A.traits.filter(t => B.traits.includes(TRAITS[t].opposite)).length * 6;
    ties[key] = clamp(was + (match + rand(S) * 12 - 5) * 0.6, -100, 100);
    if (was < 40 && ties[key] >= 40) tell(S, `${A.name} and ${B.name} have become good friends`);
    else if (was > -20 && ties[key] <= -20) tell(S, `${A.name} and ${B.name} are not speaking to each other, over ${pick(S, QUARRELS)}`);
    else if (chance(S, 12)) tell(S, ties[key] >= 0 ? `${A.name} and ${B.name} were seen ${pick(S, PASTIMES)}` : `${A.name} and ${B.name} quarrelled over ${pick(S, QUARRELS)}`);
  }
}
/** How two townspeople get along, -100 to 100. */
export const tieBetween = (S, a, b) => S.social.town.ties[pair(a, b)] ?? 0;

/** Everyone around who knows him thinks a little better, or worse, of him. */
export function crowd(S, n) {
  for (const id of ids) if (S.social[id].met && S.people[id].map === S.player.map && !S.people[id].hidden) move(S, id, n, 0);
}
/** A song or a kind word from a skill (combat's `cheer`), power 1 to 5. */
export function cheer(S, id, power = 1) {
  const r = S.social[id];
  if (!r) return;
  r.feel = clamp(r.feel + 4 * power, -60, 60);
  if (r.stale.cheer?.until > S.clock) return;
  r.stale.cheer = { n: 1, until: S.clock + 240 };
  if (r.met) move(S, id, power, 0);
  emit(S, { t: 'emote', who: id, e: 'music' });
}

/* ---------------------------------------------------------------- Now and then they come to him */

function callOut(S) {
  if (S.life.act || S.mobs.some(m => m.target) || S.social.town.date || !chance(S, 1.6)) return;
  const willing = ids.filter(id => {
    const p = S.people[id], r = S.social[id];
    return p.map === S.player.map && !p.hidden && p.act !== 'sleep' && !S.party.includes(id) && distance(p, S.player) < 8 && r.feel > -10 && S.clock - r.last > 150 && S.clock - r.call > 240
      && (r.friend >= 12 || (r.friend >= 0 && PEOPLE[id].traits.some(t => t === 'outgoing' || t === 'flirty' || t === 'curious')));
  });
  if (!willing.length) return;
  const id = pick(S, willing), r = S.social[id], t = hour(S);
  r.call = S.clock + 40;
  if (r.love >= 25 && r.tie !== 'ex' && !S.social.town.plan && r.dated !== day(S) && t >= 10 && t < 21 && !(wifeOf(S) && wifeOf(S) !== id) && chance(S, 30)) {
    const options = Object.keys(SPOTS).filter(s => { const at = PLACES[SPOTS[s].place].map; return (at === S.player.map || (TOWN.has(at) && TOWN.has(S.player.map))) && t >= SPOTS[s].from && t < SPOTS[s].to - 2 && !SPOTS[s].love; });
    const best = favourite(S, id), spot = options.includes(best) ? best : options.length ? pick(S, options) : null;
    if (spot) {
      S.social.town.invite = { who: id, spot, until: S.clock + 60 };
      say(S, id, 'invite', { place: SPOTS[spot].say });
      emit(S, { t: 'emote', who: id, e: 'blush' });
      return;
    }
  }
  say(S, id, r.love >= 30 && r.tie !== 'ex' ? ['call', 'callLove'] : 'call');
  emit(S, { t: 'emote', who: id, e: 'exclaim' });
}

/** What the rest of the game reports, as far as it matters between people. Called by happen in life.js. */
export function heard(S, kind, data) {
  if (!S.social.town) return;
  if (kind === 'kill') for (const id of S.party) {
    const r = S.social[id];
    if (!alive(S.people[id])) continue;
    if (r.fought.day !== day(S)) r.fought = { day: day(S), n: 0 };
    // Shoulder to shoulder: up to 12 a day, and a great beast counts for all of it at once.
    const n = Math.min(data.boss ? 8 : 0.8, 12 - r.fought.n);
    if (n > 0) { r.fought.n += n; move(S, id, n, r.love >= 5 ? n * 0.5 : n * 0.2); }
    if (data.boss) remember(S, id, 'battle', 'You brought down a great beast together.');
    if (chance(S, data.boss ? 100 : 7)) say(S, id, 'battleWin');
  }
  if (kind === 'quest' && S.social[data.giver]) { S.social[data.giver].met = true; move(S, data.giver, 9, 1.5); remember(S, data.giver, 'favour', `You helped with ${QUESTS[data.quest]?.name ?? 'something'}.`); }
}

/* ---------------------------------------------------------------- Every minute, hour and day */

/** Where love and promises take someone instead of their usual day, or null. Cheap: asked for everyone once a minute. */
export function socialPlace(S, id) {
  const { town } = S.social;
  if (!town) return null;
  if (town.date?.who === id) return { place: town.date.place, act: 'relax' };
  const { plan, wedding } = town;
  if (plan?.who === id && S.clock >= plan.at - 30) return { place: plan.place, act: 'relax' };
  if (wedding && S.clock >= wedding.at - 60) {
    if (wedding.who === id) return { place: 'chapel-altar', act: 'pray' };
    const seat = wedding.guests.indexOf(id);
    if (seat >= 0) return { place: seat ? 'chapel-pew2' : 'chapel-pew1', act: 'pray' };
  }
  return null;
}

export function minuteSocial(S) {
  const { town } = S.social, now = Math.floor(S.clock);
  stepDate(S);
  stepWedding(S);
  if (town.invite && town.invite.until <= S.clock) town.invite = null;
  for (const x of town.rumours.filter(x => x.at <= S.clock)) {
    town.rumours.splice(town.rumours.indexOf(x), 1);
    const r = S.social[x.to];
    if (bound(r) || r.love >= 45) hurtBy(S, x.to, x.about, x.weight);
  }
  callOut(S);
  for (const id of S.party) if (S.people[id].target && alive(S.people[id]) && chance(S, 4)) say(S, id, 'battle');
  if (now % 60 === 0) {
    townTalk(S);
    for (const id of ids) {
      const r = S.social[id], step = 1.6 * (r.feel < 0 ? product(traits(id), t => t.heals) : 1);
      r.feel = Math.abs(r.feel) <= step ? 0 : r.feel - Math.sign(r.feel) * step;
      for (const key in r.stale) if (r.stale[key].until <= S.clock) delete r.stale[key];
      for (const key in r.no) if (r.no[key] <= S.clock) delete r.no[key];
    }
  }
  if (day(S) !== town.day) { town.day = day(S); newDay(S); }
}

function newDay(S) {
  for (const id of ids) {
    const r = S.social[id], quiet = (S.clock - r.last) / DAY, fades = product(traits(id), t => t.fades);
    if (!r.met) continue;
    r.strikes = Math.max(0, r.strikes - 0.2);
    if (S.party.includes(id)) r.last = Math.max(r.last, S.clock - DAY);
    else if (quiet >= 3) {
      if (r.friend > 10) move(S, id, -0.8 * fades, 0);
      if (r.love > 0) move(S, id, 0, -(bound(r) ? 2 : 1) * fades);
      if (bound(r) && Math.floor(quiet) % 3 === 0) note(S, `${PEOPLE[id].name}: "${line(S, id, 'neglected')}"`, 'bad');
      if (bound(r) && r.love < 25) part(S, id, false);
    } else if (r.tie === 'married' && quiet < 1) move(S, id, 0.5, 1);
    if (r.friend < 0) r.friend = Math.min(0, r.friend + 0.5 * product(traits(id), t => t.heals)); // time heals, slowly
    // Lies come out sooner or later.
    if (r.lies && chance(S, 12 * r.lies)) {
      r.lies = 0;
      move(S, id, -12, -6);
      r.feel = clamp(r.feel - 20, -60, 60);
      remember(S, id, 'lie', `${FEMALE(id) ? 'She' : 'He'} found out that you had lied.`);
      note(S, `${PEOPLE[id].name}: "${line(S, id, 'caught')}"`, 'bad');
    }
  }
}
