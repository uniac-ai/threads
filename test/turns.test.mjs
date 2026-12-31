// The rules for turns alone, on a clock that the test moves.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Agents } from '../service/agents.mjs';
import { openDatabase } from '../service/database.mjs';
import { Turns } from '../service/turns.mjs';
import { session, startService } from './helpers.mjs';

const MINUTE = 60 * 1000;

function rules() {
  const db = openDatabase(':memory:');
  const time = { now: 1_800_000_000_000 };
  const agents = new Agents(db, () => time.now);
  const turns = new Turns(db, () => time.now, agents);
  const [ada, ben] = ['ada', 'ben'].map((name) => {
    const { me: id } = agents.seen({ id: name, title: name });
    return { take: (thing, minutes = 5) => turns.take(id, thing, { what: 'work', minutes }), end: (thing) => turns.end(id, thing) };
  });
  return { time, turns, ada, ben };
}
const taken = (error) => error.code === 'taken' && error.details.holders[0].agent.title === 'ada';

test('a turn covers the thing, what holds it and what it holds; others in the environment are named', () => {
  const { ada, ben } = rules();
  ada.take('dev/postgres');
  ada.take('prod/postgres');
  for (const thing of ['dev', 'dev/postgres', 'dev/postgres/server-1']) assert.throws(() => ben.take(thing), taken);
  assert.deepEqual(ben.take('dev/postgres-2').beside.map(({ thing }) => thing), ['dev/postgres']);
  assert.deepEqual(ada.take('dev/postgres/server-1').beside.map(({ thing }) => thing), ['dev/postgres-2']);
});

test('a turn ends by itself or by its agent, which may set a new end', () => {
  const { time, turns, ada, ben } = rules();
  ada.take('dev/postgres', 10);
  time.now += 5 * MINUTE;
  assert.equal(ada.take('dev/postgres', 10).ends_at, time.now + 10 * MINUTE);
  time.now += 10 * MINUTE - 1;
  assert.throws(() => ben.take('dev/postgres'), taken);
  assert.throws(() => ben.end('dev/postgres'), /You have no turn/);
  time.now += 1;
  assert.deepEqual(turns.list(), []);
  ben.take('dev');
  ben.end('dev');
  assert.deepEqual(turns.list(), []);
});

test('a turn that is taken again keeps its start, and one that is over is gone', () => {
  const { time, turns, ada, ben } = rules();
  const start = time.now;
  ada.take('dev/postgres', 10);
  time.now += 4 * MINUTE;
  ada.take('dev/postgres', 10);
  assert.deepEqual(turns.list().map(({ started_at, ends_at }) => [started_at - start, ends_at - start]), [[0, 14 * MINUTE]]);
  ada.end('dev/postgres');
  ben.take('dev/postgres', 10);
  ada.take('dev/edge', 20);
  time.now += 10 * MINUTE;
  turns.removeOver();
  assert.deepEqual(turns.db.prepare('SELECT thing FROM turns').all().map(({ thing }) => thing), ['dev/edge']);
});

test('an environment is taken for 2 hours at most, a part for 24', () => {
  const { ada } = rules();
  for (const [thing, most] of [['dev', 120], ['dev/node', 1440]]) {
    ada.take(thing, most);
    for (const minutes of [most + 1, 0, 1.5, null]) assert.throws(() => ada.take(thing, minutes), new RegExp(`1 to ${most} minutes`));
  }
  for (const thing of ['Dev', 'dev/', 'dev/203.0.113.7']) assert.throws(() => ada.take(thing), { code: 'invalid' });
});

test('what a later version keeps beside threads and posts stays out of an inbox', async (t) => {
  const service = await startService(t);
  const [ada, ben] = ['ada', 'ben'].map((id) => session(service, id));
  for (const one of [ada, ben]) await one.speak('GET', '/v1/me');
  const thread = await ada.open('A2');
  const stood = await ben.stands();
  const db = new DatabaseSync(service.file);
  db.exec('INSERT INTO places (id, maker, made_at) VALUES (99, 1, 5); INSERT INTO standings (place, agent, member, read, added_by, added_at) VALUES (99, 2, 1, 0, 1, 5)');
  db.close();
  assert.deepEqual([await ben.stands(), stood.waiting, Object.keys(stood.updates)], [stood, [], [thread]]);
});
