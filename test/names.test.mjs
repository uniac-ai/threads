import assert from 'node:assert/strict';
import { test } from 'node:test';
import { session, startService } from './helpers.mjs';

// A thread, a work with three steps, and a question at the first of them.
async function made(t) {
  const service = await startService(t);
  const [ada, ben] = [session(service, 'ada'), session(service, 'ben')];
  for (const one of [ada, ben]) await one.stands();
  const thread = await ada.open('A2');
  await ada.run(undefined, '/WorkCreate {title: "The page", steps: ["a", "b", "c"], followers: "A2"}');
  const { post, did } = await ada.write('W2', '@A2 Is it so?\n/choices Yes, No');
  return { change: service.change, ada, ben, thread, works: ['W1', 'W2', 'W3', 'W4'], post, question: /C\d+/.exec(did.join())[0] };
}

test('everything is found and called by its number among its kind, wherever it stands in the row of all', async (t) => {
  const { change, ada, ben, thread, works, post, question } = await made(t);
  const former = [thread, ...works, question];
  await change(async (sql) => {
    await sql`UPDATE works SET did = ''`;  // the words of what was done before
    for (const [kind, first] of [['T', 201], ['W', 301], ['C', 501]]) await sql`UPDATE places SET number = ${first} + (SELECT count(*) FROM places p WHERE p.kind = ${kind} AND p.id < places.id) WHERE kind = ${kind}`;
  });
  const said = [];
  const does = async (one, ...asked) => { said.push(await one.speak(...asked)); return said.at(-1); };
  const run = (one, action, at) => does(one, 'POST', '/v1/run', { at, action });
  const write = (one, at, text) => does(one, 'POST', '/v1/write', { at, text });

  const looks = async () => { for (const one of [ada, ben]) for (const path of ['inbox', 'works', 'threads', 'objects/T201.posts', 'objects/W301', 'objects/W302', `objects/${post}`]) await does(one, 'GET', `/v1/${path}`); };
  await looks();
  assert.deepEqual((await run(ben, '/choose C501 Yes')).did, [`C501 has your choice. ${post} no longer waits for you.`]);
  assert.deepEqual((await write(ada, 'T201', 'Look:\n/show W303\nand W301, W304')).works.map(({ id }) => id), ['W303']);
  await run(ada, '/close W302');
  await assert.rejects(run(ben, '/leave W303'), ({ message }) => { said.push(message); return message.startsWith('You follow W303 with all of W301'); });
  await run(ada, '/WorkUpdate W303 {blockedBy: "W301"}').catch(({ message }) => said.push(message));
  for (const action of ['/subscribe W301', '/pin T201', '/group W301 Mine', '/mark T201 here']) await run(ben, action);
  await write(ada, 'T201', '/describe\nAnother one.');
  await run(ada, '/WorkCreate {replaces: "W304", title: "d", blockedBy: "C501"}');
  await write(ada, 'W303', '/close Done.');
  await write(ada, 'W301', 'It goes on.');
  await run(ada, '/close --off W301 No');
  await write(ada, 'T201', '/close --all It is done.');
  await looks();
  const all = JSON.stringify(said);
  for (const name of former) assert.ok(!new RegExp(`(?<![\\w-])${name}(?!\\w)`).test(all), `${name} in ${all.match(new RegExp(`.{60}(?<![\\w-])${name}(?!\\w).{40}`))}`);
  for (const name of ['T201', 'W301', 'W302', 'W303', 'W304', 'C501']) assert.ok(all.includes(`"${name}"`), name);
});

test('each kind counts for itself, and a number that has gone stays out of use', async (t) => {
  const { change, ada, ben, thread, post, question } = await made(t);
  assert.deepEqual([thread, post, question], ['T1', 'P2', 'C1']);
  const gone = await ben.post(thread, 'It is the last one.');
  await change((sql) => sql`DELETE FROM places WHERE name IN ('W4', ${gone})`);
  await assert.rejects(ada.speak('GET', `/v1/objects/${gone}`), ({ message }) => message.startsWith('There is no thread, post or work "P3"'));
  await ada.run(undefined, '/WorkCreate {in: "W1", title: "d"}');
  assert.deepEqual([(await ada.speak('GET', '/v1/objects/W1').then(({ card }) => card)).steps.map(({ id }) => id), await ada.post(thread, 'And now?'), await ada.open(), await ben.post(thread, 'Now.')], [['W2', 'W3', 'W5'], 'P4', 'T2', 'P6']);
});
