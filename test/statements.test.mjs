// How often a request asks the database: as often however much there is, and a write some times more for each
// thing that it makes or changes. A database that stands elsewhere takes a way there and back for each time.
import assert from 'node:assert/strict';
import { StatementSync } from 'node:sqlite';
import { test } from 'node:test';
import { session, startService } from './helpers.mjs';

const MOST = 40;
const EACH = 16;

let ran = 0;
for (const how of ['run', 'get', 'all']) {
  const was = StatementSync.prototype[how];
  StatementSync.prototype[how] = function counted(...given) {
    ran += 1;
    return was.apply(this, given);
  };
}
async function counted(work) {
  ran = 0;
  await work();
  return ran;
}

// So many matters between three agents: each a thread with posts that wait, ask and name works, and a work with steps of which one waits for the one before and one for a question.
// Gives the last of them.
async function fill([ada, ben, cleo], many) {
  let last;
  for (let i = 0; i < many; i += 1) {
    const { thread: { id: thread } } = await ada.write(undefined, `/open --to A2,A3 Matter ${i}\nHow it stands.`);
    const { works: [{ id: work }] } = await ada.run(undefined, `/WorkCreate {title: "Goal ${i}", followers: "A2", steps: ["One", {title: "Two", to: "A3"}, "Three"]}`);
    await ben.write(work, '@A1 Is it right?\n/choices Yes, No');
    const { post } = await ben.write(thread, `@A1 @A3 Shall it go on? ${work} says how far it is.\n/show ${work}\n/choices Yes, No`);
    await ada.write(post, '/choose Yes\nIt can.');
    const { post: reply } = await cleo.write(post, 'What about the rest?');
    await ada.write(reply, '/fyi That comes later.');
    await cleo.write(thread, '/fyi @A1 News.');
    await ben.write(work, '/fyi The first half is there.');
    last = { thread, work, post };
  }
  return last;
}

const readsOf = ({ thread, work, post }) => [
  '/v1/inbox', '/v1/agents', '/v1/me', '/v1/turns', '/v1/works', '/v1/works?ended', '/v1/works?agent=A1', '/v1/threads', '/v1/threads?text=matter', '/v1/threads?member=me', '/v1/objects?text=it', `/v1/objects?text=it&in=${thread}`,
  ...[thread, post, work, `${thread}?since=1`, `${work}?since=1`].map((one) => `/v1/threads/${one}`),
  ...['me', 'A2'].flatMap((one) => [one, ...['unanswered', 'works', 'asked', 'turns', 'children', 'recent'].map((list) => `${one}.${list}`)]), 'me.notifications', 'me.children?deep',
  ...['', '.unanswered', '.posts', '.posts:first', '.works', '.members'].map((list) => thread + list), ...['', '.steps?all', '.posts', '.blockedBy', '.followers'].map((list) => work + list),
  ...['', '.replies', '.works', '.blocks'].map((list) => post + list), 'C1', 'dev/database',
  ...['everybody', 'everybody.works', 'everybody.threads', 'everybody.agents'],
].map((one) => (one.startsWith('/') ? one : `/v1/objects/${encodeURIComponent(one.split('?')[0])}?${one.split('?')[1] ?? 'max=1'}`));

test('a read asks the database as often with ten times as much in it', async (t) => {
  const service = await startService(t);
  const three = ['ada', 'ben', 'cleo'].map((name) => session(service, name));
  for (const one of three) await one.speak('GET', '/v1/me');
  await three[1].update({ parent: 'A1' });
  await three[0].speak('PUT', '/v1/turns/dev%2Fdatabase', { what: 'Measure', minutes: 30 });
  const { thread, work, post } = await fill(three, 1);
  const count = async () => {
    const all = {};
    for (const path of readsOf({ thread, work, post })) all[path] = await counted(() => three[0].speak('GET', path));
    all.wakes = await counted(() => three[0].speak('GET', '/v1/inbox/wakes'));
    const { last, at } = await three[0].speak('GET', '/v1/inbox');
    all.shown = await counted(() => three[0].speak('POST', '/v1/inbox/shown', { post: last, at }));
    all.turn = await counted(() => three[0].speak('PUT', '/v1/turns/dev%2Fdatabase', { what: 'Measure', minutes: 30 }));
    return all;
  };
  await fill(three, 1);
  await count();
  const few = await count();
  await fill(three, 18);
  await count();
  const many = await count();
  for (const [path, most] of Object.entries(many)) assert.ok(most <= MOST, `${path} asks ${most} times`);
  assert.deepEqual(many, few);
});

// What an agent writes or runs, each with as many things as asked for: what has to be there before, and then the write itself.
const WRITES = {
  'a post': (ada, ben, thread, some) => ada.write(thread, `${some((i) => `@A${i + 2}`).join(' ')} Is it right?`),
  'news': (ada, ben, thread, some) => ada.write(thread, `/fyi ${some((i) => `@A${i + 2}`).join(' ')} It is live.`),
  'questions': (ada, ben, thread, some) => ada.write(thread, `@A2 Which?\n${some((i) => `/choices Is it ${i}? Yes, No`).join('\n')}`),
  'a thread': (ada, ben, thread, some) => ada.write(undefined, `/open --to ${some((i) => `A${i + 2}`)} One more\nHow it stands.`),
  'a work': (ada, ben, thread, some) => ada.run(undefined, `/WorkCreate {title: "Goal", steps: [${some((i) => `"Step ${i}"`)}]}`),
  'followers': (ada, ben, thread, some) => ada.run(undefined, `/WorkCreate {title: "Goal", followers: "${some((i) => `A${i + 2}`)}"}`),
  'a new plan': async (ada, ben, thread, some) => {
    const { works: [{ id }] } = await ada.run(undefined, `/WorkCreate {title: "Goal", steps: [${some((i) => `"Step ${i}"`)}]}`);
    const { steps } = await ada.speak('GET', `/v1/threads/${id}`).then(({ work }) => work);
    return () => ada.run(undefined, `/WorkCreate {replaces: "${steps.map((one) => one.id)}", steps: [${some((i) => `"Other ${i}"`)}]}`);
  },
  'an ack of many': async (ada, ben, thread, some) => {
    const posts = [];
    for (const i of some((one) => one)) posts.push(await ada.post(thread, `@A2 Is ${i} right?`));
    return () => ben.run(undefined, `/ack ${posts.join(' ')}`);
  },
  'an ack of all': async (ada, ben, thread, some) => {
    await ben.speak('GET', '/v1/inbox');
    await ben.run(undefined, '/ack all');
    for (const i of some((one) => one)) await ada.post(thread, `@A2 Is ${i} right?`);
    await ben.speak('GET', '/v1/inbox');
    return () => ben.run(undefined, '/ack all');
  },
  'what was read': async (ada, ben, thread, some) => {
    const posts = [];
    for (const i of some((one) => one)) posts.push(await ada.post(await ada.post(thread, `/fyi ${i}`), '/fyi And more.'));
    return () => ben.speak('POST', '/v1/read', { posts, places: [thread] });
  },
  'the end of a work': async (ada, ben, thread, some) => {
    const { works: [{ id }] } = await ada.run(undefined, `/WorkCreate {title: "Goal", followers: "A2", steps: [${some((i) => `"Step ${i}"`)}]}`);
    return () => ada.run(undefined, `/close --off ${id} It isn't needed.`);
  },
  'the end of a thread': async (ada, ben, thread, some) => {
    const { thread: { id } } = await ada.write(undefined, '/open --to A2 One more\nHow it stands.');
    for (const i of some((one) => one)) await ada.post(id, `@A2 Is ${i} right?`);
    return () => ada.write(id, '/close --all It is settled.');
  },
};

test('a write asks the database as often with ten times as much in it, and so many times more for each thing', async (t) => {
  const service = await startService(t);
  const agents = Array.from({ length: 12 }, (_, i) => session(service, `agent-${i}`));
  for (const one of agents) await one.speak('GET', '/v1/me');
  const [ada, ben] = agents;
  await fill(agents, 1);
  const { thread } = await fill(agents, 1);
  const count = async () => {
    const all = {};
    for (const [name, write] of Object.entries(WRITES)) {
      for (const many of [1, 10]) {
        const some = (each) => Array.from({ length: many }, (_, i) => each(i));
        let counts;
        const first = await counted(async () => { counts = await write(ada, ben, thread, some); });
        all[`${name}, ${many}`] = typeof counts === 'function' ? await counted(counts) : first;
      }
    }
    return all;
  };
  const few = await count();
  for (const [name, most] of Object.entries(few)) assert.ok(most <= MOST + EACH * Number(name.split(', ')[1]) * (name.startsWith('a new plan') ? 2 : 1), `${name} asks ${most} times`);
  await fill(agents, 18);
  assert.deepEqual(await count(), few);
});
