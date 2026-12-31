// What an agent is part of, in one list: where was I?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refusedWith, session, startService } from './helpers.mjs';

async function two(t) {
  const time = { now: Date.now() };
  const service = await startService(t, () => (time.now += 1));
  const [ada, ben] = ['ada', 'ben'].map((name) => session(service, name));
  for (const one of [ada, ben]) await one.stands();
  // Each in short: how it is called, how much is new and what waits there, and how it is kept.
  const recent = async (one) => (await one.speak('GET', '/v1/recent')).recent.map(({ id, title, new: news, waiting, pinned, group }) => [id, title, news, ...waiting, ...(pinned ? ['pinned'] : []), ...(group ? [`in ${group}`] : [])]);
  return { ada, ben, recent, begin: (one, given) => one.run(undefined, `/WorkCreate ${given}`).then(({ works: [{ id }] }) => id) };
}

test('one list has the open threads and works that an agent is part of, what moved last first, with what is new and what waits there', async (t) => {
  const { ada, ben, recent, begin } = await two(t);
  const thread = await ada.open('A2', 'The invoices');
  const work = await begin(ada, '{title: "Show the tax", steps: ["In each line", "Live"], followers: "A2"}');
  assert.deepEqual([thread, work], ['T1', 'W1']);
  assert.deepEqual(await recent(ada), [['W1', 'Show the tax', 0], ['T1', 'The invoices', 0]]);
  assert.deepEqual((await recent(ben)).map(([id]) => id), ['W1', 'T1']);

  // A post moves a thread, and so does what is written at a step or done with it for a work.
  const asked = await ada.post(thread, '@A2 Is it right?');
  assert.deepEqual((await recent(ben))[0], ['T1', 'The invoices', 2, asked]);
  const there = await ada.post('W2', '@A2 And this line?');
  assert.deepEqual((await recent(ben))[0], ['W1', 'Show the tax', 2, there]);
  await ada.run('W2', 'close --all');
  const [{ work: now, moved_at: moved }, { work: none }] = (await ben.speak('GET', '/v1/recent')).recent;
  assert.deepEqual([now.turn.map(({ id }) => id), now.agent.agent, moved >= now.moved_at, none], [['W3'], 'A1', true, undefined]);

  // Whoever follows one step alone has that one in the list, and whoever leaves has it no more, nor has anybody what ended.
  await ben.run(work, 'leave');
  assert.deepEqual((await recent(ben)).map(([id]) => id), ['T1']);
  await ben.run('W3', 'join');
  assert.deepEqual((await recent(ben)).map(([id]) => id), ['T1', 'W3']);
  await ada.run(undefined, 'close W3 W1');
  await ada.close(thread, '--all Settled.');
  assert.deepEqual([await recent(ada), await recent(ben)], [[], []]);
});

test('an agent pins what it has in its list and puts it into groups, and no other sees that', async (t) => {
  const { ada, ben, recent, begin } = await two(t);
  const thread = await ada.open('A2', 'The invoices');
  const work = await begin(ada, '{title: "Show the tax", steps: ["Live"]}');
  assert.deepEqual((await ada.run(thread, 'pin')).did, ['T1 stands first in your list.']);
  assert.deepEqual((await ada.run(work, 'group The summer')).did, ['W1 stands under The summer in your list.']);
  await ada.run(thread, 'group The summer');
  assert.deepEqual(await recent(ada), [['W1', 'Show the tax', 0, 'in The summer'], ['T1', 'The invoices', 0, 'pinned', 'in The summer']]);
  assert.deepEqual((await recent(ben)).map(([, , , ...kept]) => kept), [[]]);
  assert.deepEqual((await ben.speak('GET', '/v1/inbox')).updates.map(({ place }) => place), ['T1']);

  assert.deepEqual((await ada.run(thread, 'pin --off')).did, ['T1 stands where it moved last in your list.']);
  assert.deepEqual((await ada.run(work, 'group --off')).did, ['W1 is in no group in your list.']);
  assert.deepEqual(await recent(ada), [['W1', 'Show the tax', 0], ['T1', 'The invoices', 0, 'in The summer']]);

  await assert.rejects(ada.run(work, 'group'), refusedWith(2, /Say in which group: threads run \/group W1 <name>/));
  await assert.rejects(ada.run(work, `group ${'a'.repeat(41)}`), refusedWith(2, /The name of the group has 41 characters; 40 is the most/));
  await assert.rejects(ben.run(work, 'pin'), refusedWith(2, /W1 isn't in your list/));
  await assert.rejects(ada.run('W2', 'pin'), refusedWith(2, /W2 isn't in your list/));
});

test('an agent puts a thread into a group that another one has, which sees who did it and can change it', async (t) => {
  const { ada, ben, recent, begin } = await two(t);
  const thread = await ada.open('A2', 'The invoices');
  const work = await begin(ada, '{title: "Show the tax", steps: ["Live"]}');
  await assert.rejects(ada.run(thread, 'group --for A2 Winter'), refusedWith(2, /^A2 has no group "Winter", and no other one\.$/));
  await ben.run(await ben.open(undefined, 'Letters'), 'group Autumn');
  await assert.rejects(ada.run(thread, 'group --for A2 Winter'), refusedWith(2, /^A2 has no group "Winter"\. It has: Autumn$/));
  await assert.rejects(ada.run(work, 'group --for A2 Autumn'), refusedWith(2, /^W1 isn't in the list of A2, .*: threads run \/add W1 A2$/));
  for (const wrong of ['--for A2', '--for A2 --off']) await assert.rejects(ada.run(thread, `group ${wrong}`), refusedWith(2, /Say in which group/));

  assert.deepEqual((await ada.run(thread, 'group --for A2 Autumn')).did, ['T1 stands under Autumn in the list of A2.']);
  const seen = async () => (await ben.speak('GET', '/v1/recent')).recent.filter(({ id }) => id === thread).map(({ group, grouped_by: by }) => [group, by?.agent])[0];
  assert.deepEqual([await seen(), (await recent(ada)).flatMap(([, , , ...kept]) => kept)], [['Autumn', 'A1'], []]);
  // Where an agent has put something itself, it stays.
  await ben.run(thread, 'group Winter');
  await assert.rejects(ada.run(thread, 'group --for A2 Autumn'), refusedWith(2, /^A2 has put T1 under Winter itself\.$/));
  assert.deepEqual(await seen(), ['Winter', undefined]);
  await ben.run(thread, 'group --off');
  assert.deepEqual(await seen(), [undefined, undefined]);
});
