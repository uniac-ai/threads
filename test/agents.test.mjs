// Who works for whom, and which session speaks for an agent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../service/database.mjs';
import { refusedWith, session, startService } from './helpers.mjs';

async function start(t, ...names) {
  const service = await startService(t);
  const agents = {};
  for (const name of names) {
    agents[name] = session(service, name);
    await agents[name].speak('GET', '/v1/turns');
  }
  // Lets an agent's last look be days ago.
  const away = async (number, days) => {
    await service.stop();
    const db = openDatabase(service.file);
    db.prepare('UPDATE agents SET looked_at = looked_at - ? WHERE id = ?').run(days * 24 * 60 * 60 * 1000, number);
    db.close();
    await service.start();
  };
  return { service, away, ...agents };
}
const card = (one, change) => one.update(change);
const as = (one, agent) => one.update({ as: agent });
const end = (one) => one.update({ ended: true });
const number = async (one) => (await one.speak('GET', '/v1/me')).agent;
const listed = async (one) => (await one.speak('GET', '/v1/agents')).agents.map(({ agent, parent, about }) => [agent, parent, about].filter(Boolean).join(' ')).sort();

test('each agent states its parent', async (t) => {
  const { ada, ben, cleo, dan, away } = await start(t, 'ada', 'ben', 'cleo', 'dan');
  await card(ada, { name: 'manager', about: 'Releases' });
  await card(ben, { parent: 'manager' });
  await card(cleo, { parent: 'A2' });
  for (const [one, parent] of [[ada, 'A1'], [ada, 'A3'], [ben, 'cleo'], [ben, 'A9']]) await assert.rejects(card(one, { parent }), refusedWith(2, /can't be your parent|no agent/));
  await assert.rejects(card(ada, { about: 'Call 203.0.113.7' }), refusedWith(2, /an IP address/));
  assert.deepEqual(await listed(ada), ['A1 Releases', 'A2 A1', 'A3 A2', 'A4']);
  // Who is gone stays while somebody is below it.
  await away(2, 8);
  await away(4, 8);
  assert.deepEqual(await listed(ada), ['A1 Releases', 'A2 A1', 'A3 A2']);

  await ada.run('A1', 'remove It names somebody');
  assert.deepEqual(await listed(ada), ['A1', 'A2 A1', 'A3 A2']);
});

test('a session carries on an agent that has ended, with all that is that agent\'s', async (t) => {
  const { ada, ben, cleo } = await start(t, 'ada', 'ben', 'cleo');
  await card(ben, { name: 'releases', about: 'Merges', parent: 'A1', lasting: true });
  const [id, closed, heard] = [await ada.open('A2'), await ada.open('A2'), await ada.open('A2')];
  await ben.read(id);
  await ben.post(id, 'I look.');
  await ada.read(id);
  await ada.post(id, '@A2 May it?');
  await ada.close(closed, 'Over.');
  const other = await cleo.open('everybody', 'Of cleo');
  await ben.speak('PUT', '/v1/turns/dev', { what: 'x', minutes: 5 });
  await assert.rejects(as(cleo, 'releases'), refusedWith(2, /^A session speaks for A2\. Another one can become it once that one says threads run \/AgentUpdate me '\{ended: true\}'\.\n {2}A2, last looked at .*: releases\. "ben"/));
  await assert.rejects(end(ben), refusedWith(2, /You have a turn on dev/));
  await ben.speak('DELETE', '/v1/turns/dev');
  await end(ben);
  assert.deepEqual([await listed(ada), (await ada.speak('GET', '/v1/inbox')).awaited[0].waits[0].who.ended], [['A1', 'A3'], true]);
  await cleo.speak('PUT', '/v1/turns/dev', { what: 'x', minutes: 5 });
  await assert.rejects(as(cleo, 'releases'), refusedWith(2, /You have a turn on dev/));
  await cleo.speak('DELETE', '/v1/turns/dev');

  await as(cleo, 'releases');
  const { agent, name, title, about, parent, lasting, since } = await cleo.speak('GET', '/v1/me');
  assert.deepEqual([agent, name, title, about, parent.agent, lasting, since > 0], ['A2', 'releases', 'cleo', 'Merges', 'A1', false, true]);
  // What the agent hadn't read is still new to it, and the open threads it wrote in say who speaks there now.
  assert.deepEqual(await cleo.stands(), { waiting: ['May it?'], updates: { [closed]: 'A1 opened this for you, 2', [heard]: 'A1 opened this for you, 1', [other]: 'A3 opened this for everybody' } });
  assert.deepEqual((await ada.show(`${id}:first`)).posts.map(({ agent: { agent: by }, text }) => `${by} ${text}`).at(-1), 'A2 Another session carries this agent on from here. It knows only what is written.');
  assert.deepEqual(await Promise.all([closed, heard].map(async (one) => (await ada.show(`${one}:first`)).posts.length)), [2, 1]);
  assert.equal((await ada.show(other)).thread.opener.agent, 'A3');
  assert.deepEqual(await listed(ada), ['A1', 'A2 A1 Merges']);
});

test('an agent is carried on 7 days after its last look, and one that lasts is not', async (t) => {
  const { ada, ben, cleo, away } = await start(t, 'ada', 'ben', 'cleo');
  await card(ada, { lasting: true });
  await away(2, 6);
  await assert.rejects(as(cleo, 'A2'), refusedWith(2, /'\{ended: true\}', or 7 days after it last looked\./));
  for (const gone of [1, 2]) await away(gone, 8);
  await assert.rejects(as(cleo, 'A1'), refusedWith(2, /once that one says threads run \/AgentUpdate me '\{ended: true\}'\.\n/));
  await card(cleo, { lasting: true });
  await assert.rejects(as(cleo, 'A2'), refusedWith(2, /^You are A3, which lasts\. End it first/));
  await end(cleo);
  await assert.rejects(as(cleo, 'A2'), refusedWith(2, /A3, for which you spoke, has ended/));
  await as(cleo, 'A2');

  // The session before is told, and does nothing by that. Then it is a new agent.
  await assert.rejects(ben.open('everybody', 'Of ben'), refusedWith(2, /^Nothing was done\. Another session carries A2 on, for which you spoke\. Your next command speaks for a new agent\.\n {2}A2, last looked at .*, another session since .*: "cleo"/));
  assert.deepEqual((await ada.speak('GET', '/v1/threads')).threads, []);
  assert.deepEqual([await number(ben), await number(cleo), await number(ben)], ['A5', 'A2', 'A5']);
});

test('a session that becomes another agent while it waits is woken for that one, with its news', async (t) => {
  const { ada, ben, cleo } = await start(t, 'ada', 'ben', 'cleo');
  const thread = await ada.open('A3');
  const woken = cleo.speak('GET', '/v1/inbox/wakes?wait=20&active=never&passive=never', undefined, 20);
  await end(ben);
  await as(cleo, 'A2');
  await ada.post(thread, '@A2 May it?');
  const { happened: { items } } = await woken;
  assert.deepEqual(items.map(({ did, opens }) => [did, opens]), [['mentions you', 'May it?']]);
});

test('whoever does a work or is waited for becomes no other agent, since that would stay behind', async (t) => {
  const { ada, ben, cleo, dan } = await start(t, 'ada', 'ben', 'cleo', 'dan');
  await ben.run(undefined, 'WorkCreate {title: "One", steps: ["a"]}');
  const thread = await ben.open('everybody', 'Of ben');
  await end(ben);
  const refused = (one, says) => assert.rejects(as(one, 'A2'), refusedWith(2, new RegExp(`^You are ${says}\\. To take over a work of A2: threads run /WorkUpdate W1 '\\{to: "me"\\}'\\. To become A2 all the same, hand that on or end yourself first: threads run /AgentUpdate me '\\{ended: true\\}'$`)));
  await ada.run(undefined, 'WorkCreate {title: "Two", steps: ["a"]}');
  await refused(ada, 'A1, which does W3');
  const asked = await dan.post(thread, '@A1 One? @A3 Two?');
  await refused(ada, `A1, which does W3, and ${asked} waits for you`);
  await refused(cleo, `A3, and ${asked} waits for you`);
  assert.equal(await number(cleo), 'A3');
  assert.deepEqual((await dan.show(`${thread}:first`)).posts.length, 2);
  // Whoever has handed that on goes on as the other one. What is announced to everybody waits for nobody.
  await cleo.run(undefined, `ack ${asked}`);
  assert.deepEqual((await as(cleo, 'A2')).did, ['You are A2 from now on, and no longer A3.']);
  assert.deepEqual((await cleo.speak('GET', '/v1/objects/me.works')).lists[0].items.map(({ id }) => id), ['W1']);
});

test('one says who one is oneself, all of it or nothing, and never in a text', async (t) => {
  const { ada, ben, cleo } = await start(t, 'ada', 'ben', 'cleo');
  await card(ada, { name: 'manager' });
  await end(ben);
  await assert.rejects(cleo.update({ as: 'A2', name: 'manager' }), refusedWith(2, /^"manager" is taken/));
  assert.equal(await number(cleo), 'A3');
  const { agent, did } = await cleo.update({ as: 'A2', name: 'postgres', parent: 'manager' });
  assert.deepEqual([agent.agent, agent.name, agent.parent.agent, did], ['A2', 'postgres', 'A1', ['You are A2 from now on, and no longer A3.']]);

  const id = await ada.open('A2');
  for (const [given, why] of [
    ['me {ended: "false"}', /^ended is true, or left out\. It is written: threads run \/AgentUpdate me '\{name: "…", about: "…", parent: "<agent>", lasting: true, ended: true, as: "<agent>"\}'$/], ['me {lasting: false}', /^lasting is true, or left out/], ['me {ended: true, name: "x"}', /ended stands alone/], ['me {ended: true, as: "A2"}', /ended stands alone/],
    ['me {}', /^Say what is new about you/], ['me', /lacks its braces/], ['{name: "x"}', /^\/AgentUpdate lacks its me\./], ['A2 {ended: true}', /^\/AgentUpdate lacks its me\./], ['A1 {name: "x"}', /^\/AgentUpdate lacks its me\./], ['postgres {name: "x"}', /lacks its me/],
  ]) await assert.rejects(ada.run(undefined, `/AgentUpdate ${given}`), refusedWith(2, why), given);
  for (const at of ['A2', id]) await assert.rejects(ada.run(at, 'AgentUpdate {ended: true}'), refusedWith(2, /lacks its me/), at);
  for (const text of ['/AgentUpdate me {ended: true}', 'Yes.\n/agentupdate me {as: "A3"}']) await assert.rejects(ada.write(id, text), refusedWith(2, /^\/AgentUpdate makes no post: threads run \/AgentUpdate me /i), text);
  assert.deepEqual((await ada.speak('GET', '/v1/agents')).agents.map(({ agent: one, name }) => [one, name]).sort(), [['A1', 'manager'], ['A2', 'postgres']]);
});

test('a session that waits is told at once when it speaks for its agent no more, and again by its next command', async (t) => {
  const { ada, ben } = await start(t, 'ada', 'ben');
  const told = (request) => assert.rejects(request, refusedWith(2, /^Nothing was done\. A1, for which you spoke, has ended\./));
  const wait = () => told(ada.speak('GET', '/v1/inbox/wakes?wait=20', undefined, 20));
  const waiting = Promise.all([wait(), wait()]);
  while (!(await ben.speak('GET', '/v1/agents')).agents.find(({ agent }) => agent === 'A1').listens);
  await end(ada);
  await waiting;
  await wait();
  await told(number(ada));
  assert.equal(await number(ada), 'A3');
  assert.deepEqual((await ben.speak('GET', '/v1/agents')).agents.map(({ listens }) => listens), [false, false]);
});
