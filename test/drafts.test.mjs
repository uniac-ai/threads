// What an agent has half written, kept for that agent alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Agents } from '../service/agents.mjs';
import { openDatabase } from '../service/database.mjs';
import { Drafts } from '../service/drafts.mjs';
import { Reading } from '../service/reading.mjs';
import { aToken, isAbout, ownDatabase, refusedWith, seconds, session, startService } from './helpers.mjs';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const words = (text, ...acts) => ({ acts, text });
const GONE = words('');
const list = async (one) => (await one.speak('GET', '/v1/drafts')).drafts;
const keep = (one, place, draft, { since = 0, by = 'a page', age = 0 } = {}) => one.speak('PUT', `/v1/drafts/${place}`, { ...draft, since, by, age });

test('a draft is there for its agent alone, and shows nowhere else', async (t) => {
  const service = await startService(t);
  const token = aToken();
  const [ada, ben, cleo] = [session(service, undefined, token), session(service, 'ben'), session(service, 'cleo', aToken())];
  const thread = await ben.open('everybody');
  await ada.read(thread);
  const stands = async () => [await ben.show(`${thread}:first`), await ben.stands(), await ben.speak('GET', `/v1/threads?text=Half`), await ben.speak('GET', '/v1/changes')];
  const before = JSON.stringify(await stands());
  const half = words('Half written', { action: 'ask', fields: { to: 'A2' } });
  const { changed } = await keep(ada, thread, half);
  assert.deepEqual(await list(ada), [{ place: thread, changed, ...half }]);
  // It is no change that wakes anybody.
  assert.equal(JSON.stringify(await stands()).replace(/"looked_at":\d+/g, ''), before.replace(/"looked_at":\d+/g, ''));

  assert.deepEqual(await list(cleo), []);
  await keep(cleo, thread, words('Of another one'));
  for (const wrong of [list, (one) => keep(one, thread, GONE, { since: changed })]) {
    await assert.rejects(wrong(ben), refusedWith(2, /^Only an agent with a token of its own/));
    await wrong(session(service, undefined, aToken()));
  }
  await service.stop();
  await service.start();
  assert.deepEqual((await list(ada)).map(({ text }) => text), ['Half written']);
});

test('whoever knew the last change goes on from it, and nobody writes over words they never saw', async (t) => {
  let now = Date.now();
  const service = await startService(t, () => now);
  const ada = session(service, 'ada', aToken());
  const [computer, phone] = ['the computer', 'the phone'];
  const texts = async () => (await list(ada)).map(({ text }) => text);
  const first = await keep(ada, 'P7', words('Begun'), { by: computer, age: 1000 });
  assert.ok(isAbout(first.changed, now - 1000));
  // Whatever the clock of a device says, what goes on from the last change is newer.
  const next = await keep(ada, 'P7', words('Begun, and on'), { by: phone, since: first.changed, age: 10 * MINUTE });
  assert.deepEqual(next, { changed: first.changed + 1 });

  // However new it is, also when it was sent or cancelled there.
  now += 10 * MINUTE;
  for (const draft of [words('a'), GONE]) {
    assert.deepEqual(await keep(ada, 'P7', draft, { by: computer, since: first.changed }), { changed: next.changed, stands: words('Begun, and on') });
  }
  assert.deepEqual(await texts(), ['Begun, and on']);
  // Who wrote it knows it, also without having heard that it arrived.
  assert.ok(!(await keep(ada, 'P7', words('Begun, and'), { by: phone })).stands);
  assert.ok(!(await keep(ada, 'P7', GONE, { by: phone })).stands);
  assert.deepEqual(await texts(), ['']);
  // Where nothing was, nothing needs to be known as gone.
  assert.deepEqual(await keep(ada, 'P8', GONE), { changed: 0 });
  assert.equal((await list(ada)).length, 1);
});

test('what was sent or cancelled gives way to what is newer, and to nothing older', async (t) => {
  let now = Date.now();
  const service = await startService(t, () => now);
  const ada = session(service, 'ada', aToken());
  const [computer, phone] = ['the computer', 'the phone'];
  const { changed: since } = await keep(ada, 'P7', words('Begun'), { by: computer });
  const sent = await keep(ada, 'P7', GONE, { by: computer });
  now += 10 * MINUTE;
  assert.deepEqual(await keep(ada, 'P7', words('Begun, long ago'), { by: phone, since, age: 11 * MINUTE }), { changed: sent.changed, stands: GONE });
  assert.ok(isAbout((await keep(ada, 'P7', words('Begun anew'), { by: phone, since, age: 5 * MINUTE })).changed, now - 5 * MINUTE));
  assert.deepEqual((await list(ada)).map(({ text }) => text), ['Begun anew']);
});

test('a draft wakes those who wait with the token of its agent, and tells nobody else that there is one', async (t) => {
  const service = await startService(t);
  const token = aToken();
  const [ada, again, unproven, ben, cleo] = [session(service, 'ada', token), session(service, 'elsewhere', token), session(service, 'ada'), session(service, 'ben'), session(service, 'cleo', aToken())];
  await ada.stands();
  const changes = (one, known, wait = 0) => one.speak('GET', `/v1/changes?${new URLSearchParams(known)}&wait=${wait}`, undefined, wait);
  const others = [ben, cleo];
  const [own, ...known] = await Promise.all([again, ...others].map((one) => changes(one, {})));
  assert.deepEqual(known.map(Object.keys), [['since', 'read'], ['since', 'read', 'drafts']]);
  await assert.rejects(changes(unproven, {}), refusedWith(2, /has a token/));
  const waits = changes(again, own, 8);
  // A page from before drafts waits as it always did.
  const before = changes(again, { since: own.since }, 1).then(() => Date.now());
  const wait = others.map((one, i) => changes(one, known[i], 1));
  const began = Date.now();
  await seconds(0.2);
  await keep(ada, 'P7', words('Half'));
  const now = await Promise.race([waits, seconds(5)]);
  assert.deepEqual([now.since, now.drafts === own.drafts], [own.since, false]);
  assert.deepEqual(await Promise.all(wait), known);
  assert.ok(await before - began > 900);
  assert.deepEqual(await changes(again, now), now);
  // No inbox that waits looks again for it.
  const looks = t.mock.method(Reading.prototype, 'wakes').mock;
  const inbox = ben.speak('GET', '/v1/inbox/wakes?wait=1', undefined, 1);
  await seconds(0.2);
  const looked = looks.callCount();
  assert.ok(looked);
  await keep(ada, 'P7', words('Half'));
  await seconds(0.2);
  assert.equal(looks.callCount(), looked);
  await inbox;
});

test('drafts go thirty days after their last change, and the oldest first when there are many', async (t) => {
  let now = Date.now();
  const { sql, close } = await openDatabase(await ownDatabase(t, () => close()));
  const { me } = await new Agents(sql, Date.now).seen({ own: 'a key', title: 'Ada' });
  const drafts = new Drafts(sql, () => now);
  const has = async (...places) => { const all = await drafts.list(me); return places.map((place) => all.some((one) => one.place === place)); };
  const writes = (place, age = 0) => drafts.keep(me, place, { ...words('x'), since: 0, by: 'a page', age });
  await writes('T1');
  now += 29 * DAY;
  for (let i = 1; i < 300; i += 1) await writes(`P${i}`, 300 - i);
  assert.deepEqual([(await drafts.list(me)).length, ...await has('T1')], [300, true]);
  await writes('nothing');
  await writes('T2');
  assert.deepEqual([(await drafts.list(me)).length, ...await has('T1', 'P1', 'P2', 'nothing', 'T2')], [300, false, false, true, true, true]);
  now += 30 * DAY - 200;
  await drafts.removeOld();
  assert.deepEqual(await has('P99', 'P101', 'T2'), [false, true, true]);
});

test('what never goes into a thread is in no draft, and neither in the log nor in the database', async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada', aToken());
  const secret = `gh${'p'}_${'a1'.repeat(15)}`;
  // Typed slowly, it was kept before anybody could know it.
  const { changed } = await keep(ada, 'P7', words(`It is ${secret.slice(0, 20)}`));
  for (const draft of [words(`It is ${secret}`), words('', { action: 'ask', fields: { to: secret } }), words('', { action: 'ask', fields: { [secret]: '' } }), words('', { action: secret, fields: {} })]) {
    await assert.rejects(keep(ada, 'P7', draft, { since: changed }), refusedWith(2, /^The draft looks like it holds a GitHub token\.$/));
  }
  // It was told to a page that wrote there without having seen it.
  assert.ok((await keep(ada, 'P7', words('Apart'), { by: 'another page' })).stands);
  await keep(ada, 'P7', GONE, { since: changed });
  assert.deepEqual([await service.holds('Apart'), await service.holds(secret.slice(0, 20)), JSON.stringify(service.log).includes(secret.slice(0, 20))], [false, false, false]);
});

test('a draft has its form, its place and its size', async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada', aToken());
  for (const place of ['T1', 'P12', 'A7', 'nothing']) assert.ok((await keep(ada, place, words('x'))).changed);
  for (const place of ['', 'p7', 'x', '__proto__', 'T1:latest', `P${'1'.repeat(10)}`]) await assert.rejects(keep(ada, encodeURIComponent(place), words('x')), refusedWith(2, /./), place);
  for (const bad of [{}, { text: 'x' }, { acts: [], text: 7 }, { acts: {}, text: '' }, words('', null), words('', { action: 'ask' }), words('', { action: 'ask', fields: [] }), words('', { action: 'ask', fields: { to: ['A2'] } })]) {
    await assert.rejects(keep(ada, 'P7', bad), refusedWith(2, /^A draft is a text, and actions with their fields\.$/), JSON.stringify(bad));
  }
  for (const times of [{ since: -1 }, { since: 'x' }, { age: -5 }, { age: 0.5 }, { age: null }]) await assert.rejects(keep(ada, 'P7', words('x'), times), refusedWith(2, /says since which change/));
  for (const by of ['', 7, null, 'x'.repeat(300)]) await assert.rejects(keep(ada, 'P7', words('x'), { by }), refusedWith(2, /^The draft's writer /));
  // A long one is no post yet.
  assert.ok(!(await keep(ada, 'P7', words('x'.repeat(12_000)))).stands);
  await assert.rejects(keep(ada, 'P7', words('x'.repeat(17_000))), refusedWith(2, /at most 16384 bytes/));
});
