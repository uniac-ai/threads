import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { refusedWith, session, startService } from './helpers.mjs';

async function three(t) {
  const service = await startService(t);
  const agents = ['ada', 'ben', 'cy'].map((id) => session(service, id));
  for (const one of agents) await one.stands();
  return { service, agents, read: (one, name, how = '') => one.speak('GET', `/v1/objects/${encodeURIComponent(name)}${how}`) };
}
const name = ({ id, place, thing, agent, name: list }) => id ?? place ?? thing ?? agent ?? list;
const named = ({ lists }) => Object.fromEntries(lists.map((list) => [list.name, list.items.map(name)]));

test('each object says how it stands, and has its own lists', async (t) => {
  const { agents: [ada, ben, cy], read } = await three(t);
  await ada.open('A2', 'Tax');
  assert.equal(await ada.post('T1', '@A2 # May it go live?\nIt adds two columns.\n/choices Yes, Not yet'), 'P3');
  await ada.run(undefined, 'WorkCreate {title: "The tax is live", steps: ["Read", "Live"], followers: "A3"}');
  await ada.write('W2', '@A2 Is it right?');
  await ben.write('P3', '/choose Yes\n/fyi W1 can go on.');
  await ada.run(undefined, '/WorkUpdate W3 {blockedBy: "W2, P8"}');
  await ada.speak('PUT', '/v1/turns/dev%2Fshop', { what: 'Look', minutes: 5 });

  assert.deepEqual(named(await read(ada, 'everybody')), { works: ['W1'], threads: ['T1'], turns: ['dev/shop'], agents: ['A1', 'A2', 'A3'] });
  assert.deepEqual(named(await read(ben, 'me')), { unanswered: ['P8'], notifications: ['T1'], works: [], asked: [], recent: ['T1'], turns: [], children: [] });
  // Its own works stand under these, and not once more among all that it is part of.
  assert.deepEqual([(({ works, recent }) => [works, recent])(named(await read(ben, 'A1'))), named(await read(ben, 'A1.recent')).recent], [[['W1'], ['T1']], ['W1', 'T1']]);
  // Those that it follows stand below its own where one asks for its works alone.
  await cy.run(undefined, 'WorkCreate {title: "The tax is in the letters", followers: "A2"}');
  assert.deepEqual([named(await read(cy, 'me')).works, named(await read(cy, 'me.works')).works, named(await read(cy, 'A2.works')).works, named(await read(cy, 'A2')).works], [['W4'], ['W4', 'W1'], ['W4'], []]);
  await cy.run(undefined, '/close --off W4 Not needed');
  assert.deepEqual(named(await read(ben, 'T1')), { unanswered: [], posts: ['P3'], works: ['W1'], members: ['A2', 'A1'] });
  assert.deepEqual(named(await read(ada, 'T1')).posts, ['P9'], 'it goes on at the reply that is new');
  assert.deepEqual(named(await read(ben, 'W1')), { steps: ['W2', 'W3'], blockedBy: [], posts: ['P8'], followers: ['A1', 'A3'] });
  assert.deepEqual(named(await read(ben, 'W3')), { steps: [], blockedBy: ['W2', 'P8'], posts: [], followers: ['A1', 'A3'] });
  assert.deepEqual(named(await read(ben, 'P3')), { replies: ['P9'], works: [] });
  assert.deepEqual((await read(ben, 'C1')).lists[0].items.map(({ words, by }) => [words, by.map(name)]), [['Yes', ['A2']], ['Not yet', []]]);
  assert.deepEqual([(await read(ben, 'dev/shop')).card.turns.map(name), (await read(ben, 'dev')).card.turns.map(name), (await read(ben, 'prod/shop')).card.turns], [['dev/shop'], ['dev/shop'], []]);

  // Each is the same by any of its names, and a list has no letter that counts.
  assert.deepEqual(named(await read(ben, 'w1.STEPS')), named(await read(ben, 'W1.steps')));
  assert.equal((await read(ada, 'A1')).card.agent, (await read(ada, 'me')).card.agent);
  // A post is there with what it answers, whole as long as that is short enough together, and the nearest first.
  assert.deepEqual((await read(cy, 'P9')).card.above.map(({ id, opens }) => [id, opens]), [['T1', undefined], ['P3', 'May it go live?']]);
  assert.equal((await read(cy, 'P3')).card.text, '@A2\n\nIt adds two columns.');
  // Whoever describes a thread stands in front of what they say there, whoever opened it, and so does who calls a work off.
  const opened = (await read(ben, 'T1')).card.said;
  await ben.read('T1');
  await ben.write('T1', '/describe\nTwo columns.');
  const { said } = (await read(cy, 'T1')).card;
  assert.deepEqual([opened, said].map(({ agent, text }) => [agent.agent, text]), [['A1', 'How it stands.'], ['A2', 'Two columns.']]);
  // A thing can have a dot in its name.
  await ada.speak('PUT', '/v1/turns/prod%2Fshop.example', { what: 'Look', minutes: 5 });
  assert.deepEqual([(await read(ben, 'prod/shop.example')).card.turns.map(name), (await read(ben, 'prod/shop.example.queue')).lists.map(name), (await read(ben, 'prod.queue')).lists.map(name)], [['prod/shop.example'], ['queue'], ['queue']]);
  const whole = async (post) => (await read(cy, post)).card.above.filter(({ kind }) => kind === 'post').map(({ id, isWhole }) => [id, !!isWhole]);
  assert.deepEqual(await whole('P9'), [['P3', true]]);
  const long = await ada.write('P9', `# Long\n${'x'.repeat(3990)}`);
  const last = await ben.write(long.post, 'Well.');
  assert.deepEqual(await whole(last.post), [['P3', false], ['P9', false], [long.post, true]]);
});

test('posts are found by their words, everywhere or in one place, by the passage with the first of them', async (t) => {
  const { agents: [ada, ben, cy] } = await three(t);
  const thread = await ada.open('A2', 'Size');
  const long = await ada.post(thread, `# How large is it?\n${'It fills the window. '.repeat(20)}Its **zoom** of 90%\nis right for most, ${'and so on. '.repeat(20)}`);
  const reply = await ben.post(long, '/fyi Zoom is no way, 90% of the size is.');
  await ada.run(undefined, 'WorkCreate {title: "It is smaller", steps: ["Zoom is out"]}');
  const step = await ben.write('W2', 'No zoom any more.');
  const gone = await cy.post(thread, 'My zoom is a secret.');
  await cy.run(gone, 'remove It says too much');
  const found = async (query, one = cy) => (await one.speak('GET', `/v1/objects?${query}`)).lists.filter((list) => list.name === 'posts').flatMap((list) => [list.count, ...list.items.map((item) => [item.id, item.in, item.opens])]);
  const passages = { [long]: '… It fills the window. Its zoom of 90% is right for most, and so on. and so on. and so on. and so on. …', [reply]: 'Zoom is no way, 90% of the size is.', [step.post]: 'No zoom any more.' };
  const of = (...posts) => [posts.length, ...posts.map((post) => [post, post === step.post ? 'W2' : thread, passages[post]])];
  assert.deepEqual(await found('text=ZOOM'), of(step.post, reply, long));
  assert.deepEqual(await found('text=zoom+90%25'), of(reply, long));
  // At a place they are those there and at any depth below it, and it is named as elsewhere.
  for (const [place, posts] of [[thread, [reply, long]], [long, [reply, long]], ['W1', [step.post]], ['w2', [step.post]], ['W22', null], ['A1', null]]) {
    if (posts) assert.deepEqual(await found(`text=zoom&in=${place}`), of(...posts), place);
    else await assert.rejects(found(`text=zoom&in=${place}`), refusedWith(2, /^(There is no thread, post or work "W22"\.|A1 is an agent, and --in takes a thread, a post or a work\.)/));
  }
  assert.deepEqual((await cy.speak('GET', `/v1/objects?text=size&in=${thread}`)).lists.map(name), ['posts'], 'no thread is looked for there');
  // What is closed is looked through where one asks for that, or for the place itself.
  await ada.close(thread, 'It is smaller.');
  assert.deepEqual([await found('text=zoom'), await found('text=zoom&closed'), await found(`text=zoom&in=${thread}`)], [of(step.post), of(step.post, reply, long), of(reply, long)]);
  for (let i = 0; i < 12; i += 1) await ben.write('W2', `Try ${i}`);
  const { items, count } = (await cy.speak('GET', '/v1/objects?text=try')).lists.find((list) => list.name === 'posts');
  assert.deepEqual([count, items.length, items[0].opens], [12, 10, 'Try 11']);
  // The page asks for them alone, and has none before somebody said what is sought.
  assert.equal((await cy.speak('GET', '/v1/posts?text=try')).count, 12);
  assert.deepEqual([(await cy.speak('GET', '/v1/posts?text=')).items, (await cy.speak('GET', '/v1/posts?text=try&ref=env%3Adev')).items], [[], []]);
});

test('a thread and a work say how many posts are there at any depth, which wait for whoever reads, and which are new', async (t) => {
  const { agents: [ada, ben, cy], read } = await three(t);
  const stands = async (one, place) => { const { count, waiting, new: unseen, isUnread } = (await read(one, place)).lists.find((list) => list.name === 'posts').all; return [count, waiting, unseen, isUnread]; };
  const thread = await ada.open('A2', 'Tax');
  const first = await ada.post(thread, 'One.');
  const reply = await ada.post(first, '/fyi @A2 A cent more.');
  const other = await ada.post(first, 'Or less.');
  const ask = await ada.post(thread, '@A2 May it?');
  assert.deepEqual(await stands(cy, thread), [5, [], ['P2', first, ask], true]);
  assert.deepEqual(await stands(ada, thread), [5, [], [], false]);
  assert.deepEqual(await stands(ben, thread), [5, [ask], ['P2', first, reply], true]);
  // Nobody opens each reply, so one that wasn't told to somebody is never named as new.
  await ben.read(thread);
  assert.deepEqual(await stands(ben, thread), [5, [ask], [reply], false]);
  await ben.read(`${thread}:${reply}`);
  assert.deepEqual(await stands(ben, thread), [5, [ask], [], false], `${other} was told to nobody`);
  await ada.run(undefined, 'WorkCreate {title: "The tax is live", steps: ["Read", "Live"], followers: "A2"}');
  const { post } = await ada.write('W2', 'It is read.');
  assert.deepEqual([await stands(ben, 'W1'), await stands(ben, 'W2'), await stands(ben, 'W3')], [[1, [], [post], true], [1, [], [post], true], [0, [], [], true]]);
  // Who reads the posts themselves needs none of it.
  assert.equal((await read(ben, `${thread}.posts`)).lists[0].all, undefined);
});

test('what is told to one agent alone no other one reads', async (t) => {
  const { agents: [ada, ben, cy], read } = await three(t);
  await ada.open('A2', 'Tax');
  await ada.write('T1', '@A2 Is it right?');
  await assert.rejects(read(cy, 'A2.notifications'), refusedWith(2, /^What is new to A2 is told to that agent alone\.$/));
  const seen = await read(cy, 'A2');
  assert.deepEqual(named(seen), { unanswered: ['P3'], works: [], asked: [], recent: ['T1'], turns: [], children: [] });
  assert.deepEqual(seen.lists.find((list) => list.name === 'recent').items.map(({ new: count, waiting }) => [count, waiting]), [[undefined, undefined]]);
  await ben.run('T1', 'pin');
  assert.ok(!JSON.stringify(await read(cy, 'A2')).includes('pinned'));
});

test('a list shows as much as one asks for, and where the rest begins', async (t) => {
  const { agents: [ada, ben], read } = await three(t);
  await ada.run(undefined, `WorkCreate {title: "Long", steps: ${JSON.stringify(Array.from({ length: 14 }, (_, i) => `Step ${i + 1}`))}}`);
  await ada.open('A2', 'Tax');
  for (let i = 1; i <= 12; i += 1) await ada.post('T1', `Post ${i}`);
  const cut = ({ lists: [{ items, count, more, next, before }] }) => [name(items[0]), name(items.at(-1)), count, more, next, before];
  assert.deepEqual(cut(await read(ben, 'W1.steps')), ['W2', 'W11', 14, 4, 'W12', undefined]);
  assert.deepEqual(cut(await read(ben, 'W1.steps:W12')), ['W12', 'W15', 14, undefined, undefined, undefined]);
  assert.deepEqual(cut(await read(ben, 'W1.steps', '?max=3')), ['W2', 'W4', 14, 11, 'W5', undefined]);
  assert.deepEqual(cut(await read(ben, 'W1.steps', '?all')), ['W2', 'W15', 14, undefined, undefined, undefined]);
  assert.deepEqual(cut(await read(ben, 'T1.posts')), ['P17', 'P26', 13, 3, 'P27', undefined]);
  assert.deepEqual(cut(await read(ben, 'T1.posts:latest-2')), ['P28', 'P29', 13, undefined, undefined, 11]);

  // From a reply on, it stands there itself, though it would be left out as one that isn't new.
  const reply = await ben.post('P20', 'So it is.');
  await read(ben, `T1.posts:${reply}`);
  assert.equal(name((await read(ben, `T1.posts:${reply}`)).lists[0].items[0]), reply);

  for (const [what, how, says] of [
    ['T1.posts', '?all', /^posts go on growing, so they come in parts: threads read T1\.posts --max 100$/],
    ['T1.steps', '', /^T1 has no steps, but unanswered, posts, works, members\.$/],
    ['W1.steps:W99', '', /^W99 isn't among these steps\.$/],
    ['T1', '?max=0', /^--max is a number from 1 to 100\.$/],
    ['T9', '', /^There is no thread, post or work "T9"/],
    ['nobody', '', /^There is no "nobody": no agent has that name, and nobody has a turn there\. threads find looks for words\.$/],
  ]) await assert.rejects(read(ben, what, how), refusedWith(2, says), what);
});

test('a post that was read alone is read, and those before it stay new', async (t) => {
  const { agents: [ada, ben], read, service } = await three(t);
  await ada.open('A2', 'Tax');
  for (const text of ['One', 'Two', 'Three']) await ada.post('T1', text);
  const kept = () => { const db = new DatabaseSync(service.file, { readOnly: true }); try { return db.prepare('SELECT count(*) AS n FROM seen').get().n; } finally { db.close(); } };
  const news = async () => (await read(ben, 'T1.posts')).lists[0].items.filter((one) => one.isNew).map(name);
  assert.deepEqual(await news(), ['P2', 'P3', 'P4', 'P5']);
  await ben.speak('POST', '/v1/read', { posts: ['P4'], places: [] });
  assert.deepEqual(await news(), ['P2', 'P3', 'P5']);
  assert.equal((await ben.write('T1', 'Four')).did[0], '3 posts under T1 are new to you: threads read T1.posts');
  // It holds over a restart, and nothing of it is kept once all before it is read.
  await service.stop();
  await service.start();
  assert.deepEqual(await news(), ['P2', 'P3', 'P5']);
  await ben.speak('POST', '/v1/read', { posts: ['P2', 'P3'], places: [] });
  assert.deepEqual([await news(), kept()], [['P5'], 0]);
});

test('an agent shows those that work for it, each with its open works, and what each post blocks', async (t) => {
  const service = await startService(t);
  const [ada, ben, cleo, dan, eve] = ['ada', 'ben', 'cleo', 'dan', 'eve'].map((name) => session(service, name));
  for (const one of [ada, ben, cleo, dan, eve]) await one.stands();
  const read = async (one, what, how = '') => (await one.speak('GET', `/v1/objects/${what}${how}`)).lists;
  for (const [one, parent] of [[ben, 'A1'], [cleo, 'A2'], [dan, 'A1'], [eve, 'A1']]) await one.update({ parent });
  const begin = async (one, given) => (await one.run(undefined, `/WorkCreate ${JSON.stringify(given)}`)).works[0].id;
  const thread = await ada.open('', 'Limits');
  const asked = await cleo.post(thread, '@A1\n/choices Yes, Not yet\nMay they go?');
  const [question] = (await ada.speak('GET', '/v1/inbox')).waiting[0].asks;
  const own = await begin(cleo, { title: 'Limits on dev', blockedBy: question });
  const later = await begin(ben, { title: 'Limits for all', steps: ['It is on dev'], blockedBy: own });
  const [beside, other] = [await begin(ben, { title: 'The guide', steps: [['It is written', 'It is read']] }), await cleo.post(thread, '@A1 And this?')];
  const [, isRead] = (await ada.speak('GET', `/v1/works/${beside}`)).steps;
  await ben.run(undefined, `/WorkUpdate ${isRead.id} {blockedBy: "${asked}"}`);

  // Those at rest come last, and who has more to do first. One that can go on in part isn't held back.
  const [{ items }] = await read(ada, 'A1.children', '?all');
  assert.deepEqual(items.map(({ agent, level, works, rests }) => [agent, level, works.map(({ id, stands }) => `${id} ${stands}`), rests]), [['A2', 1, [`${beside} goes on`, `${later} waits for it`], undefined], ['A3', 2, [`${own} waits for it`], undefined], ['A5', 1, [], true], ['A4', 1, [], true]]);
  // So do one's own: what waits for one's own answer, and what one hasn't taken yet.
  const [mine, given] = [await begin(ada, { title: 'The letter', blockedBy: question }), await begin(ben, { title: 'The way back', to: 'A1' })];
  const stands = async (one) => (await read(one, 'A1')).find(({ name }) => name === 'works').items.map((work) => [work.id, work.stands]).sort();
  for (const one of [ada, ben]) assert.deepEqual(await stands(one), [[mine, 'waits for it'], [given, 'waits for it']]);
  for (const work of [mine, given]) await ada.run(undefined, `/close --off ${work} It was a trial.`);
  // Below somebody else the same works wait for another one.
  assert.deepEqual((await read(ada, 'A2.children', '?all'))[0].items.map(({ agent, works }) => [agent, works.map(({ id, stands }) => `${id} ${stands}`)]), [['A3', [`${own} waits`]]]);
  assert.deepEqual((await read(ada, `${asked}.blocks`))[0].items.map(({ id }) => id), [own, later]);
  assert.deepEqual((await read(ada, 'A1')).find(({ name }) => name === 'children').items.map(({ agent, works }) => [agent, works]).sort(), [['A2', undefined], ['A4', undefined], ['A5', undefined]]);
  // What blocks most stands first, though another one came later, for the agent itself and for whoever reads it. A work that waits for one of these is held too.
  for (const one of [ada, ben]) {
    const [{ items: waiting }] = await read(one, 'A1.unanswered');
    assert.deepEqual(waiting.map(({ id, post, blocks }) => [post ?? id, blocks.map((held) => `${held.id} of ${held.agent}`)]), [[asked, [`${own} of A3`, `${later} of A2`]], [other, []]]);
  }
});
