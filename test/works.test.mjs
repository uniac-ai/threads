// A work is one goal that one agent pursues. Posts show it by its number.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitting, request, understood } from '../page/control/actions.ts';
import { braces } from '../service/braces.mjs';
import { WORDS, agent, refusedWith, session, startService } from './helpers.mjs';

const DAY = 24 * 60 * 60 * 1000;

// Three agents, A1, A2 and A3, and a thread that they have read, T1 with P1. No two things happen at the same time there.
async function three(t) {
  const time = { now: Date.now() };
  const service = await startService(t, () => (time.now += 1));
  const [ada, ben, cleo] = ['ada', 'ben', 'cleo'].map((name) => session(service, name));
  for (const one of [ada, ben, cleo]) await one.stands();
  assert.equal(await ada.open(), 'T1');
  for (const one of [ben, cleo]) await one.read('T1');
  const works = (how = '') => ada.speak('GET', `/v1/works${how}`).then((found) => found.works);
  return {
    time, service, works, ada, ben, cleo,
    begin: (one, given) => one.run(undefined, `/WorkCreate ${given}`).then(({ works: [{ id }] }) => id),
    work: (id, one = ada) => one.speak('GET', `/v1/objects/${id}`).then(({ card }) => card),
    all: async () => JSON.stringify([...await works(), ...await works('?ended')], (key, value) => (key === 'looked_at' ? undefined : value)),
    // Whether something wakes an agent that it wasn't shown yet: at once, or else what is of that level too.
    async wakes(one, level) {
      const { wakes, last, at } = await one.speak('GET', `/v1/inbox/wakes?${new URLSearchParams({ active: 'never', passive: 'never', ...(level && { [level]: 0 }) })}`);
      if (wakes) await one.speak('POST', '/v1/inbox/shown', { post: last, at });
      return wakes;
    },
  };
}
const run = async (one, action) => (await one.run(undefined, action)).did;
const ids = (all) => all?.map(({ id }) => id);

test('a work is begun alone, or in a post, which shows it in place of the line', async (t) => {
  const { time, ada, begin, work } = await three(t);
  assert.deepEqual(await run(ada, '/WorkCreate {title: "The page", description: "For customers", steps: ["Write it", {title: "Have it read"}]}'), ['W1 is yours: W2 now, W3.']);
  const { title, description, agent: whose, state, done, count, steps } = await work('W1');
  assert.deepEqual([title, description, whose.agent, state, done, count, steps.map((one) => [one.title, one.state])], ['The page', 'For customers', 'A1', 'held', 0, 2, [['Write it', 'free'], ['Have it read', 'blocked']]]);
  assert.deepEqual([await run(ada, '/WorkCreate {title: "Alone"}'), (await work('W4')).state, (await work('W4')).count], [['W4 is yours.'], 'free', undefined]);

  const { did, post } = await ada.write('T1', '/fyi\nTwo:\n/WorkCreate {\n  title: "One",\n  steps: ["a",\n    "b"],\n}\nand\n/WorkCreate {title: \'Two\'} behind it\nEnd.');
  assert.deepEqual(did.slice(1), ['W5 is yours: W6 now, W7.', 'W8 is yours.']);
  const shown = (await ada.show(post)).post;
  assert.deepEqual([shown.text, ids(shown.works), shown.works[0].done], ['Two:\n/show W5\nand\n/show W8\nbehind it\nEnd.', ['W5', 'W8'], 0]);
  assert.deepEqual(ids((await ada.speak('GET', '/v1/inbox')).works), ['W8', 'W5', 'W4', 'W1']);

  // Any post can show it so, as it stands now. Each that names it is given again as it moves on.
  const [other, named] = [await ada.post('T1', '/fyi\nStill:\n/show w5 '), await ada.post('T1', '/fyi\nAbout this:\nW5\n`/show W5` shows it, and W60 is none.')];
  const none = await ada.post('T1', '/fyi About W1.');
  time.now += 1000;
  const since = time.now;
  await run(ada, '/close W6');
  assert.deepEqual([(await ada.show(post)).post.works[0].done, (await ada.show(other)).post.works[0].done, (await ada.show(named)).post.works], [1, 1, undefined]);
  assert.deepEqual([ids((await work('W5')).named), ids((await work('W1')).named)], [[named, other, post], [none]]);
  assert.deepEqual(ids((await ada.speak('GET', `/v1/threads/T1?since=${since}`)).posts), [post, other, named]);
});

test('a work given to another agent wakes it at once and waits there until that one takes it, and whoever gave it is told', async (t) => {
  const { ada, ben, cleo, begin, work, wakes } = await three(t);
  for (const one of [ada, ben]) await wakes(one);
  assert.deepEqual(await run(ada, '/WorkCreate {title: "The page", to: "A2", steps: ["a"]}'), ['W1 waits for A2 to take it: W2 now.']);
  const inbox = async () => {
    const { waiting, works } = await ben.speak('GET', '/v1/inbox');
    return [waiting.map(({ place, who: [who], did }) => `${place}: ${who.agent} ${did}`), ids(works)];
  };
  assert.deepEqual([await wakes(ben), await wakes(ben), await inbox(), (await work('W1')).state], [true, false, [['W1: A1 gives you this'], []], 'waits']);
  assert.deepEqual([await run(ben, '/ack W1'), await inbox(), (await work('W1')).state], [['W1 is yours.'], [[], ['W1']], 'held']);
  assert.deepEqual([(await ada.stands()).updates, await wakes(ada, 'active'), await wakes(ada, 'passive')], [{ W1: 'A2 took it' }, false, true]);
  assert.deepEqual(await run(ben, '/ack W1'), ['Nothing there waits for you.']);
  // Whoever goes on with it has taken it.
  await begin(ada, '{title: "Another", to: "A2", steps: ["a", "b"]}');
  await run(ben, '/close W4');
  assert.deepEqual([(await inbox())[0], (await work('W3')).agent.agent, (await work('W3')).isGiven], [[], 'A2', undefined]);
  // One that is called off before it was taken is an update for that one.
  await begin(ada, '{title: "Letters", to: "A2"}');
  await run(ada, '/close --off W6 Nobody needs it');
  assert.deepEqual([(await ben.stands()).waiting.W6, (await ben.stands()).updates.W6], [undefined, 'A1 called it off']);

  // Anybody can take it over or give it on, and whoever follows it is told.
  await run(cleo, '/join W1');
  assert.deepEqual([await run(cleo, '/WorkUpdate W1 {to: "me"}'), (await work('W1')).members.map((one) => one.agent), (await ben.stands()).updates.W1, await run(ada, '/WorkUpdate W1 {to: "A2"}')], [['W1 is yours.'], ['A1', 'A2', 'A3'], 'A3 took it', ['W1 waits for A2 to take it.']]);
  await ben.speak('GET', '/v1/inbox');
  assert.deepEqual(await run(ben, '/ack all'), ['W1 is yours.']);
});

test('a work is completed alone or with the post that says it, and its followers are told', async (t) => {
  const { ada, ben, cleo, begin, work, wakes } = await three(t);
  await begin(ada, '{title: "The page", to: "A2", steps: ["a", "b"]}');
  await run(ben, '/ack W1');
  await run(cleo, '/join W1');
  const listen = async () => [await wakes(ada, 'active'), await wakes(cleo, 'active')];
  await listen();
  assert.deepEqual([await run(ben, '/close W2'), (await ada.stands()).updates, await listen()], [['W2 is complete. No post says what came of it. That goes with it like this: threads write W2 "/close <what came of it>"', 'W3 is next: b.'], { W1: 'A2 completed W2' }, [false, false]]);
  // The post that says it stands in the work, or elsewhere in what it belongs to.
  const { did, post } = await ben.write(await ben.post('T1', 'Is it there?'), '/close W3\nIt is there.');
  assert.deepEqual([did[1], (await ada.show(post)).post.completed, (await ada.show(post)).post.text, (await work('W3')).said], ['W3 is complete.', [{ id: 'W3', title: 'b', agent: 'A2' }], 'It is there.', post]);
  const { did: closed, post: last } = await ben.write('W1', '/close All of it.');
  const { state, said: words, ended_by: by } = await work('W1');
  assert.deepEqual([closed, state, words, by.agent], [[`${last} is in W1.`, 'W1 is complete.'], 'completed', last, 'A2']);
  // That it is completed is time-sensitive for who began it, and passive for every other one.
  assert.deepEqual([await listen(), (await ada.stands()).updates.W1, (await cleo.stands()).updates.W1], [[true, false], 'A2 completed it, 1', 'A2 completed it, 1']);
});

test('what a work or its line lacks is said, with how it goes on, and nothing changes', async (t) => {
  const { ada, ben, begin, all } = await three(t);
  for (const given of ['{title: "On", steps: ["a", "b"]}', '{title: "Over"}', '{title: "Off"}', '{title: "Given", to: "A2"}']) await begin(ada, given);
  for (const action of ['/close W4', '/close --off W5 Not needed']) await run(ada, action);
  const post = await ada.post('T1', '@A2 See W1.');
  const before = await all();
  const theirs = /^A1 does W1\. To do it yourself from here on: threads run \/WorkUpdate W1 '\{to: "me"\}'$/;
  for (const [one, action, why] of [
    [ada, 'close W3', /^W3 is blocked: W2 isn't complete, A1 does it\. /], [ada, 'close W99', /^There is no thread, post or work "W99"/], [ada, 'close W4', /^W4 is completed already\./], [ada, 'close --off W4 No', /^W4 is completed already\./], [ben, 'WorkUpdate W4 {to: "me"}', /^W4 is completed already\./], [ada, 'close W5', /^W5 is called off already\./],
    [ada, 'close --off W1', /why/], [ada, 'close W1 Not needed', /--off/],

    [ben, 'WorkUpdate W1 {title: "Mine"}', theirs], [ben, 'WorkUpdate W1 {to: "me", title: "Mine"}', theirs], [ben, 'close --off W1 Not mine', theirs], [ada, 'WorkUpdate W1 {}', /^Say what is new about W1: title, description, to or blockedBy\.$/],
    [ada, 'WorkCreate The page', /lacks its braces/], [ada, 'WorkCreate {title: "a", due: "Monday"}', /^\/WorkCreate has no due, but title, description, to, steps, followers, in, blockedBy, blocks, replaces\./], [ada, 'WorkCreate {title: "a", followers: {a: "b"}}', /^followers are agents, such as "A2,A5"\./],
    [ada, 'WorkCreate {title: ["a"]}', /^title is a text in quotes\./], [ada, 'WorkCreate {title: "a", steps: "b"}', /^Steps are a list/], [ada, 'WorkCreate {title: "a", to: "nobody"}', /no agent "nobody"/], [ada, 'WorkCreate {title: "a"} b', /takes no more words/],
    [ada, `WorkCreate {title: "${'x'.repeat(81)}"}`, /81 characters; 40 is the most/], [ada, `WorkCreate {title: "a", steps: ["${'x'.repeat(81)}"]}`, /81 characters; 80 is the most/], [ada, `WorkCreate {title: "a", steps: [${'"b", '.repeat(21)}]}`, /holds 20 at most, and not 21/],
  ]) await assert.rejects(run(one, `/${action}`), refusedWith(2, why), action);
  for (const [attempt, why] of [
    // In a thread it would close that, so it is said where the words go.
    [() => ada.write('T1', '/close W2\nIt is there.'), /^This closes T1, and W2 would be its outcome\. To close that one: threads write W2 "\/close …"$/],
    [() => ada.speak('GET', '/v1/threads/A2'), /^A2 is an agent\.$/],
    [() => ada.write(post, '/WorkCreate {title: "Three"}\n/close W99\nBoth.'), /"W99"/],
  ]) await assert.rejects(attempt(), refusedWith(2, why));
  assert.equal(await all(), before);
});

test('of a work changes what is named, and in a post all of it is done as it was written', async (t) => {
  const { ada, ben, begin, work } = await three(t);
  await begin(ada, '{title: "Caf\\u00e9", description: "For customers", steps: ["a", "b"]}');
  assert.deepEqual([(await work('W1')).title, await run(ada, '/WorkUpdate W1 {title: "The new page"}'), (await work('W1')).title, (await work('W1')).description], ['Café', ['W1 is changed.'], 'The new page', 'For customers']);
  await run(ada, '/WorkUpdate W1 {description: ""}');
  assert.equal((await work('W1')).description, undefined);
  const at = await ada.post('T1', 'How do they go on?');
  const { did } = await ada.write(at, '/workcreate {in: "w1", title: "c", blocked_by: "w2"}\n/close w2 w3\nAnd this.');
  assert.deepEqual([did.slice(1), (await work('W1')).steps.map((one) => [one.title, one.state])], [['W4 is in W1, blocked by W2.', 'W2 is complete.', 'W3 is complete.'], [['a', 'completed'], ['b', 'completed'], ['c', 'free']]]);
  // A reply that says how a work goes on waits for whom a plain one does.
  const ask = await ben.post('T1', 'How is it?');
  const waits = async (text) => (await ada.write(ask, text)).waits.map((one) => one.agent);
  assert.deepEqual([await waits('Fine.'), await waits('/WorkUpdate W1 {title: "c"}\nFine.'), await waits('/close W4\n@A3 Yours?'), await waits('/fyi\n/WorkCreate {title: "New"}')], [['A2'], ['A2'], ['A3'], []]);
});

test('whoever follows a work is told as it goes on, until it leaves and until it reads the work', async (t) => {
  const { ada, ben, cleo, begin, work, works } = await three(t);
  await begin(ada, '{title: "The page", description: "For acme", steps: ["a", "b", "c", "d"]}');
  assert.deepEqual(await run(ben, '/join W1'), ['You follow W1. How it stands: threads read W1']);
  const { did, updates } = await ada.run(undefined, '/add W1 A3');
  assert.deepEqual([did, updates.map((one) => one.agent)], [['A3 follows W1 now.'], ['A3']]);
  for (const one of [ben, cleo]) for (const { did: what } of (await one.speak('GET', '/v1/inbox')).updates) assert.equal(typeof what, 'string');
  await run(ada, '/close W2');
  const told = async () => [ada, ben, cleo].reduce(async (all, one) => [...await all, (await one.stands()).updates.W1], []);
  assert.deepEqual([await told(), (await work('W1', ben)).unseen], [[undefined, 'A1 completed W2', 'A1 completed W2'], true]);
  await ben.speak('POST', '/v1/read', { posts: [], places: ['W1'] });
  await run(cleo, '/clear W1');
  assert.deepEqual([await told(), (await work('W1', ben)).unseen], [[undefined, undefined, undefined], false]);
  await run(ada, '/close W3');
  await run(ben, '/leave W1');
  await run(ada, '/close W4');
  assert.deepEqual([await told(), (await work('W1')).members.map((one) => one.agent)], [[undefined, undefined, 'A1 completed W4'], ['A1', 'A3']]);

  await begin(ben, '{title: "Another"}');
  assert.deepEqual([ids(await works()), ids(await works('?agent=A2')), await works('?ended')], [['W6', 'W1'], ['W6'], []]);
  // An agent's works are shown with those of all below it.
  for (const [one, parent] of [[cleo, 'A2'], [ben, 'A1']]) await one.update({ parent });
  await begin(cleo, '{title: "A third"}');
  assert.deepEqual([ids(await works('?agent=A1')), ids(await works('?agent=A2')), ids(await works('?agent=A3'))], [['W7', 'W6', 'W1'], ['W7', 'W6'], ['W7']]);
  assert.deepEqual(await run(ada, '/close --off W1 Nobody needs it'), ['W1 is called off.']);
  const [{ state, why }] = await works('?ended');
  assert.deepEqual([state, why, (await told())[2]], ['off', 'Nobody needs it', 'A1 called it off']);
  // What doesn't belong there anybody takes out, for good, and it stays called off.
  await run(cleo, '/remove W1 It names a customer');
  const { title, description, state: after, steps } = await work('W1');
  assert.deepEqual([title, description, after, steps.map((one) => one.title)], ['Removed by A3: It names a customer', undefined, 'off', Array(4).fill('Removed')]);
});

test('of the works that ended the last 50 are listed, and of those that go on all', async (t) => {
  const { ada, begin, works } = await three(t);
  const all = [];
  for (let i = 0; i < 52; i++) all.unshift(await begin(ada, `{title: "Number ${i}"}`));
  assert.deepEqual(ids(await works()), all);
  await run(ada, `/close ${all.join(' ')}`);
  assert.equal((await works('?ended')).length, 50);
});

test('a work that ended is gone after 30 days with all in it, and one that goes on stays whole', async (t) => {
  const { time, service, ada, begin, work, works } = await three(t);
  for (const given of ['{title: "Completed", steps: ["a"]}', '{title: "Off"}', '{title: "On", steps: ["b", "c"]}']) await begin(ada, given);
  const { post } = await ada.write(await ada.post('T1', 'Is it done?'), '/close W2 W1 W5\nDone.\nW4');
  time.now += 2 * DAY;
  await run(ada, '/close --off W3 No');
  time.now += 29 * DAY;
  await service.stop();
  await service.start();
  assert.deepEqual([ids(await works('?ended')), ids(await works()), ids((await work('W4')).steps)], [['W3'], ['W4'], ['W5', 'W6']]);
  for (const id of ['W1', 'W2']) await assert.rejects(work(id), refusedWith(2, /^There is no thread, post or work "W\d"/));
  const { text, works: shown, completed } = (await ada.show(post)).post;
  assert.deepEqual([text, shown, completed], ['Done.\nW4', undefined, [{ id: 'W5', title: 'b', agent: 'A1' }]]);
});

test('the command begins a work from standard input, and shows how far it is in lists, posts and the inbox', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const [ada, ben] = [agent(t, service, 'ada', 'Ada'), agent(t, service, 'ben', 'Ben')];
  const read = async (one, ...which) => (await one('read', ...which)).out.replace(/\d\d:\d\d UTC/g, '00:00 UTC').split(WORDS)[0];
  await ada('write', '/open --to me A title\nx');
  assert.match((await ada.given('/WorkCreate {\n  title: "It\'s a page",\n  description: "For customers",\n  steps: ["Write it",\n    "Have it read"],\n}\n', 'run')).out, /^W1 is yours: W2 now, W3\.\n {2}W1, A1, 0 of 2 done, now at W2, moved \d\d:\d\d UTC: It's a page\. W2: Write it\n$/);
  await ada('write', 'T1', 'Is it there?');
  await ada('write', 'P2', '/close W2\nIt stands.\n/show W1');
  await ben('run', '/join', 'W1');
  const now = "W1, A1, 1 of 2 done, now at W3, moved 00:00 UTC: It's a page. W3: Have it read";
  assert.match(await read(ben, 'P3'), new RegExp(`^T1: A title\nP2, .*\n> Is it there\\?\n {2}P3, A1, .*\n {2}> It stands\\.\n {2}> /show W1\n {2}completes W2: Write it\n {2}${now}$`));
  assert.match(await read(ada), new RegExp(`\nWorks:\n {2}${now.replace('now', 'your turn')}\n`));
  assert.equal(await read(ben, 'everybody.works'), `Works:\n  ${now}`);
  assert.match(await read(ben, 'T1'), new RegExp(`\nWorks:\n {2}${now}\n`));
  assert.match(await read(ben, 'me.works'), new RegExp(`\nWorks:\n {2}${now}$`), 'it follows that one');
  await ada('run', '/close', 'W3', 'W1');
  assert.match(await read(ben), /\nNotifications:\n {2}N\d+, W1, A1 completed it, 00:00 UTC: It's a page$/);
  // Reading it shows all of it, and ends the update.
  assert.equal(await read(ben, 'W1'), "W1, A1, completed by A1, 00:00 UTC: It's a page\n  > For customers\nSteps:\n  W2, completed by A1, 00:00 UTC, P3: Write it\n  W3, completed by A1, 00:00 UTC: Have it read\nFollowers: A2, A1");
  assert.match(await read(ben, 'me.notifications'), /\nNo notifications\.$/);
  assert.equal((await read(ben, 'everybody.works')).trim(), 'No works.');
  assert.match((await ben('find', 'page', '--closed')).out, /^Works:\n {2}W1, A1, completed by A1, /);
  await ada('run', '/WorkCreate', '{title: "Letters", description: "With tax", to: "A2", steps: ["Write"]}');
  assert.equal(await read(ben, 'W4'), 'W4, A2, begun by A1, waits to be taken, 0 of 1 done, moved 00:00 UTC: Letters\n  > With tax\nSteps:\n  W5, now, your turn: Write\nFollowers: A2, A1');
  await ada('run', '/close', '--off', 'W4', 'No letters');
  assert.match(await read(ben, 'W4'), /^W4, A2, begun by A1, called off by A1, 00:00 UTC: Letters\. No letters\n/);
});

test('the command names a day once, says where the steps before are, and that a question which waits for nobody was not answered', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const [ada, ben] = [agent(t, service, 'ada', 'Ada'), agent(t, service, 'ben', 'Ben')];
  const read = async (...which) => (await ada('read', ...which)).out.split(WORDS)[0];
  const day = '2099-02-01 09:00';
  await ada('run', '/WorkCreate', `{title: "The sale", steps: ["One", "Two", "Three", {title: "Four", blockedBy: "${day}"}, {title: "Five", blockedBy: "${day}"}]}`);
  await ada('run', '/close', 'W2', 'W3', 'W4');
  assert.match(await read('W1'), new RegExp(`^W1, A1, 3 of 5 done, waits for ${day}, moved [^,]*: The sale\n`));
  assert.match(await read('W1.steps', '--max', '3'), /\nSteps, 3 of 5:\n {2}2 before that: threads read W1\.steps --all\n {2}W4, completed by/);
  assert.match(await read('W1.steps', '--all'), /\nSteps:\n {2}W2, completed by/);
  // A post says which one it acks when that stands elsewhere.
  await ada('write', '/open --to me A title\nx');
  const { out } = await ben('write', 'T1', '@A1 Which?');
  const [asked] = /P\d+/.exec(out);
  await ada('write', 'W5', `/ack ${asked}\n/fyi\nThis one.`);
  assert.match(await read('W5'), new RegExp(`, acks ${asked}: This one\\.`));
  const [above] = /P\d+/.exec((await ben('write', 'T1', '@A1 When?')).out);
  const [beside] = /P\d+/.exec((await ben('write', 'T1', '@A1 Where?')).out);
  await ada('write', above, `/ack ${above} ${beside}\nTomorrow, here.`);
  assert.match(await read(above), new RegExp(`, acks ${above} and ${beside}, waits for A2: Tomorrow, here\\.`));
  await ada('run', '/WorkCreate', '{title: "Paper"}');
  await ada('write', 'W7', '/choices White, Grey\nWhich paper?');
  assert.match(await read('W7'), /Which paper\? \(C1: nobody chose yet\)/);
  await ada('run', '/close', /P\d+/.exec(await read('W7.posts'))[0]);
  assert.match(await read('W7'), /Which paper\? \(C1: nobody chose\)/);
});

test('braces are read as one writes them, with what stands behind them', () => {
  const map = (given) => new Map(Object.entries(given));
  for (const [text, value, rest = ''] of [
    ['{title: "One", \'to\': \'A2\', "steps": [“a”, "b"]}', map({ title: 'One', to: 'A2', steps: ['a', 'b'] })], ['{to: me, steps: [a, b,],}', map({ to: 'me', steps: ['a', 'b'] })], [' {\n  title:\n    "One\nTwo"\n}', map({ title: 'One\nTwo' })], ['{}', map({})],
    ['{title: "a"} and {this}\nToo.', map({ title: 'a' }), ' and {this}\nToo.'], ['{steps: [{title: "a"}]}', map({ steps: [map({ title: 'a' })] })], ['{a: {b: {c: "d"}}}', map({ a: map({ b: map({ c: 'd' }) }) })],
    [String.raw`{a: "say \"no\"", b: 'it\'s', c: "C:\\x", d: "one\ntwo"}`, map({ a: 'say "no"', b: "it's", c: 'C:\\x', d: 'one\ntwo' })], ['{a: "it\'s }, [ or {", b: \'"\', c: “"it\'s"”}', map({ a: "it's }, [ or {", b: '"', c: '"it\'s"' })], ['none', undefined, 'none'],
  ]) assert.deepEqual(braces(text), { ...(value && { value }), rest }, text);
  for (const [text, wrong] of [
    ['{a: "b"', 'A , or } is missing at the end.'], ['{a: ["b"', 'A , or ] is missing at the end.'], ['{a: "b', 'A value in quotes is missing before "b.'], ['{a: "b" c: "d"}', 'A , or } is missing before c: "d"}.'], ['{a "b"}', 'A : behind a is missing before "b"}.'],
    ['{a: }', 'A value in quotes is missing before }.'], ['{a: 5}', 'A value in quotes is missing before 5}.'], ['{, a: "b"}', 'A name is missing before , a: "b"}.'], [`${'{a: '.repeat(9)}"b"${'}'.repeat(9)}`, 'That is nested too deep.'],
  ]) assert.deepEqual(braces(text), { rest: text, wrong }, text);
});

test('whoever has a work in its inbox can look for threads', async (t) => {
  const { ada, ben, begin } = await three(t);
  await begin(ada, '{title: "The page", to: "A2"}');
  assert.deepEqual(ids((await ben.speak('GET', '/v1/threads')).threads), ['T1']);
});

test("a work is begun in the page's writing box, with words beside it or without, and a comma parts no step", async (t) => {
  const { ada, work } = await three(t);
  const { actions } = await ada.speak('GET', '/v1/actions');
  const send = async (draft) => {
    const [method, path, body] = request(actions, 'thread', 'T1', draft);
    const { works: [{ id, title }] } = await ada.speak(method, `/v1/${path}`, body);
    return [title, ...(await work(id)).steps.map((one) => one.title)];
  };
  const typed = understood(fitting(actions, 'thread'), '/WorkCreate {title: "Typed", steps: ["Write it, and read it", "Ship it"]}\nSo.');
  const chosen = { acts: [{ action: 'WorkCreate', fields: { title: 'Chosen', steps: 'a' } }], text: '' };
  assert.deepEqual([await send(typed), await send(chosen)], [['Typed', 'Write it, and read it', 'Ship it'], ['Chosen', 'a']]);
});

test('a line shows a work in a post, also below what stands alone, and not in code, and is refused where there is none', async (t) => {
  const { ada, begin, work } = await three(t);
  await begin(ada, '{title: "The page", steps: ["Write it", "Have it read"]}');
  const shown = async (post) => ids((await ada.show(post)).post.works);
  const { post, works } = await ada.write('T1', 'Both:\n/show W1\n/show W2\n/show W2');
  const { post: opened } = await ada.write(undefined, '/open The page\nIt is written here:\n/show W1');
  const code = await ada.post('T1', 'It prints\n\n```\n/show W1\n```\n\nand no more.');
  assert.deepEqual([await shown(post), ids(works), await shown(opened), await shown(code)], [['W1', 'W2'], ['W1', 'W2'], ['W1'], undefined]);
  // It is called by what it says, and not by how that is written.
  const { post: alone } = await ada.write('T1', '/show W1');
  assert.equal((await work('W1')).named.find((one) => one.id === alone).called, '“W1”');
  for (const [text, message] of [['/show W99', /^There is no .*"W99"/], ['/show T1', /^\/show is for a work, such as W8\. T1 is a thread/], ['/show', /^\/show lacks its work\. It is written \/show <work>/], ['/show W1 soon', /^\/show takes no more words\./], ['/close Done.\n/show W99', /^There is no .*"W99"/]]) {
    await assert.rejects(ada.write('T1', text), refusedWith(2, message), text);
  }
  // What a post named is forgotten with its words.
  await run(ada, `/remove ${alone} It names a customer`);
  assert.deepEqual([ids((await work('W1')).named), await shown(alone)], [[code, opened, post], undefined]);
});
