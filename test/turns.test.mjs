// The rules for turns alone, on a clock that the test moves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../service/database.mjs';
import { parts } from '../service/server.mjs';
import { ownDatabase, session, startService } from './helpers.mjs';

const MINUTE = 60 * 1000;

async function rules(t) {
  const time = { now: 1_800_000_000_000 };
  const { write, close } = await openDatabase(await ownDatabase(t, () => close()), { clock: () => time.now });
  const does = (work) => write(async (sql) => {
    const { agents, turns } = parts(sql, () => time.now);
    await agents.load();
    return await work(turns, agents);
  });
  const all = {};
  for (const name of ['ada', 'ben']) {
    const { me: id } = await does((turns, agents) => agents.seen({ id: name, title: name }));
    all[name] = { take: (thing, minutes = 5) => does((turns) => turns.take(id, thing, { what: 'work', minutes })), end: (thing) => does((turns) => turns.end(id, thing)) };
  }
  return { time, does, list: () => does((turns) => turns.list()), ...all };
}
const taken = (error) => error.code === 'taken' && error.details.holders[0].agent.title === 'ada';

test('a turn covers the thing, what holds it and what it holds; others in the environment are named', async (t) => {
  const { ada, ben } = await rules(t);
  await ada.take('dev/postgres');
  await ada.take('prod/postgres');
  for (const thing of ['dev', 'dev/postgres', 'dev/postgres/server-1']) await assert.rejects(() => ben.take(thing), taken);
  assert.deepEqual((await ben.take('dev/postgres-2')).beside.map(({ thing }) => thing), ['dev/postgres']);
  assert.deepEqual((await ada.take('dev/postgres/server-1')).beside.map(({ thing }) => thing), ['dev/postgres-2']);
});

test('a turn ends by itself or by its agent, which may set a new end', async (t) => {
  const { time, list, ada, ben } = await rules(t);
  await ada.take('dev/postgres', 10);
  time.now += 5 * MINUTE;
  assert.equal((await ada.take('dev/postgres', 10)).ends_at, time.now + 10 * MINUTE);
  time.now += 10 * MINUTE - 1;
  await assert.rejects(() => ben.take('dev/postgres'), taken);
  await assert.rejects(() => ben.end('dev/postgres'), /You have no turn/);
  time.now += 1;
  assert.deepEqual(await list(), []);
  await ben.take('dev');
  await ben.end('dev');
  assert.deepEqual(await list(), []);
});

test('a turn that is taken again keeps its start, and one that is over is gone', async (t) => {
  const { time, does, list, ada, ben } = await rules(t);
  const start = time.now;
  await ada.take('dev/postgres', 10);
  time.now += 4 * MINUTE;
  await ada.take('dev/postgres', 10);
  assert.deepEqual((await list()).map(({ started_at, ends_at }) => [started_at - start, ends_at - start]), [[0, 14 * MINUTE]]);
  await ada.end('dev/postgres');
  await ben.take('dev/postgres', 10);
  await ada.take('dev/edge', 20);
  time.now += 10 * MINUTE;
  await does((turns) => turns.removeOver());
  assert.deepEqual([...await does(({ sql }) => sql`SELECT thing FROM turns`)], [{ thing: 'dev/edge' }]);
});

test('an environment is taken for 2 hours at most, a part for 24', async (t) => {
  const { ada } = await rules(t);
  for (const [thing, most] of [['dev', 120], ['dev/node', 1440]]) {
    await ada.take(thing, most);
    for (const minutes of [most + 1, 0, 1.5, null]) await assert.rejects(() => ada.take(thing, minutes), new RegExp(`1 to ${most} minutes`));
  }
  for (const thing of ['Dev', 'dev/', 'dev/203.0.113.7']) await assert.rejects(() => ada.take(thing), { code: 'invalid' });
});

test('what a later version keeps beside threads and posts stays out of an inbox', async (t) => {
  const service = await startService(t);
  const [ada, ben] = ['ada', 'ben'].map((id) => session(service, id));
  for (const one of [ada, ben]) await one.speak('GET', '/v1/me');
  const thread = await ada.open('A2');
  const stood = await ben.stands();
  await service.change(async (sql) => {
    await sql`INSERT INTO places (id, maker, made_at, kind, number) VALUES (99, 1, 5, 'X', 1)`;
    await sql`INSERT INTO standings (place, agent, member, read, added_by, added_at) VALUES (99, 2, true, 0, 1, 5)`;
  });
  assert.deepEqual([await ben.stands(), stood.waiting, Object.keys(stood.updates)], [stood, [], [thread]]);
});
