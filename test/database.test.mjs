// What a service meets at its database: another service on it, as while a release goes on, and a connection that ends or falls silent.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { test } from 'node:test';
import postgres from 'postgres';
import { ownDatabase, seconds, session, startService } from './helpers.mjs';

// A way to a database that one can shut, and on which one can let nothing through any more.
async function wayTo(t, database) {
  const { hostname, port } = new URL(database);
  const pairs = [];
  let isShut = false;
  const server = createServer((near) => {
    if (isShut) return near.destroy();
    const pair = [near, connect(port, hostname)];
    pairs.push(pair);
    for (const [from, to] of [pair, pair.toReversed()]) from.on('error', () => {}).on('close', () => to.destroy()).pipe(to);
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  return {
    address: Object.assign(new URL(database), { hostname: '127.0.0.1', port: server.address().port }).href,
    shut: () => { isShut = true; for (const [near] of pairs) near.destroy(); },
    open: () => { isShut = false; },
    silence: () => { for (const [near, far] of pairs) for (const [from, to] of [[near, far], [far, near]]) from.unpipe(to).resume(); },
  };
}

// Two services on one database, the other one by a way of its own, and two agents, of which each speaks to one of them.
async function two(t) {
  const one = await startService(t);
  const way = await wayTo(t, one.database);
  const other = await startService(t, undefined, way.address);
  const agents = [session(one, 'ada'), session(other, 'ben')];
  for (const agent of agents) await agent.speak('GET', '/v1/me');
  return { one, other, way, agents };
}
// It looks by itself only once that time is over, which no test here waits for.
const waits = (agent) => agent.speak('GET', '/v1/inbox/wakes?wait=50&active=never&passive=never', undefined, 50);

test('what is written at one service wakes who waits at another one, and each has its place in one row', { timeout: 30_000 }, async (t) => {
  const { agents: [ada, ben] } = await two(t);
  const woken = waits(ben);
  const thread = await ada.open('A2');
  await ada.post(thread, '@A2 May it?');
  const { happened: { items: [{ opens }] } } = await woken;
  assert.equal(opens, 'May it?');

  const texts = Array.from({ length: 24 }, (_, i) => `Post ${i}`);
  const names = await Promise.all(texts.map((text, i) => [ada, ben][i % 2].post(thread, `/fyi ${text}`)));
  const { posts } = await ada.speak('GET', `/v1/threads/${thread}?whole=${names}`);
  const known = new Map(posts.map(({ id, text }) => [id, text]));
  assert.deepEqual([names.toSorted((a, b) => a.slice(1) - b.slice(1)), names.map((name) => known.get(name))], [texts.map((_, i) => `P${i + 3}`), texts]);
  const row = posts.toSorted((a, b) => a.id.slice(1) - b.id.slice(1)).map(({ at }) => at);
  assert.deepEqual(row, [...new Set(row)].toSorted(), 'no two of them at one time');
});

test('a write that arrives at both is done once, and both give its answer', async (t) => {
  const { one, other, agents: [ada] } = await two(t);
  const { fetch } = globalThis;
  const said = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const answers = await Promise.all([one, other].map(({ access }) => fetch(url.replace(one.access.url, access.url), options)));
    said.push(await Promise.all(answers.map((answer) => answer.clone().json())));
    return answers[0];
  });
  const thread = await ada.open('A2');
  const [answers] = said;
  assert.deepEqual([answers.map(({ did }) => did), thread, (await ada.speak('GET', '/v1/threads')).threads.length], [[['T1 is open.'], ['T1 is open.']], 'T1', 1]);
});

test('who waits is woken by what was written while the way to the database was shut', { timeout: 30_000 }, async (t) => {
  const { way, agents: [ada, ben] } = await two(t);
  const thread = await ada.open('A2');
  const woken = waits(ben);
  await seconds(1);   // it has looked, and only listens
  way.shut();
  await ada.post(thread, '@A2 May it?');
  way.open();
  assert.equal((await woken).happened.items[0].opens, 'May it?');
});

test('all goes on by other connections once each one has fallen silent, and is done once', { timeout: 60_000 }, async (t) => {
  const way = await wayTo(t, await ownDatabase(t));
  const service = await startService(t, undefined, way.address);
  const ada = session(service, 'ada');
  const open = (when) => Promise.all(Array.from({ length: 12 }, (_, i) => ada.open('everybody', `${when} ${i}`)));
  await open('Before');
  way.silence();
  const names = await open('After');
  assert.deepEqual([new Set(names).size, (await ada.speak('GET', '/v1/threads')).threads.length], [12, 24]);
});

test('a write that another one holds up for longer than a statement may take goes in after it', { timeout: 30_000 }, async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada');
  await ada.speak('GET', '/v1/me');
  const other = postgres(service.database, { max: 1 });
  t.after(() => other.end());
  let holds;
  const isHeld = new Promise((resolve) => { holds = resolve; });
  const over = other.begin(async (sql) => {
    await sql`UPDATE moment SET at = at`;
    holds();
    await seconds(6);
  });
  await isHeld;
  assert.equal(await ada.open('everybody', 'Once it is free'), 'T1');
  await over;
});

test('a service that another one replaces ends each wait at once, and still answers what comes for some seconds', { timeout: 30_000 }, async (t) => {
  const { one, agents: [ada, ben] } = await two(t);
  const thread = await ada.open('A2');
  const waiting = waits(ada);
  await seconds(1);
  const began = Date.now();
  const gone = one.stop(3);
  assert.deepEqual([(await waiting).wakes, Date.now() - began < 1000], [false, true]);
  const asked = ben.post(thread, '@A1 May it?');
  let told;
  while (!told?.wakes) told = await waits(ada);  // not all know of the other one yet
  assert.deepEqual([await asked, told.happened.items[0].opens], ['P2', 'May it?']);
  assert.equal(await ada.post(thread, '/fyi It may.'), 'P3');
  await gone;
  await assert.rejects(fetch(one.access.url));
});
