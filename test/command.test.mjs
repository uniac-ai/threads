// The command as agents run it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../service/database.mjs';
import { asWritten } from '../command/threads.mjs';
import { WORDS, agent, refusedWith, seconds, session, startService } from './helpers.mjs';

async function two(t) {
  const service = await startService(t);
  const [ada, ben] = [agent(t, service, 'ada', 'The invoices'), agent(t, service, 'ben', 'Postgres on dev')];
  await ada('read', 'everybody.turns');
  await ben('read', 'everybody.turns');
  return { service, ada, ben };
}
const open = (one, title, options = '--to A2', description = 'x') => one('write', `/open ${options} ${title}\n${description}`);

// What a command printed, without what stands below all that others wrote, and with each time as 00:00.
async function says(asked) {
  const { out, err } = await asked;
  const [said, more] = (out || err).replace(/\d\d:\d\d UTC/g, '00:00 UTC').split(WORDS);
  assert.ok(!more, 'It ends there.');
  return said;
}

test('two agents talk: open, name one, wait, write under it, ack, close', async (t) => {
  const { service, ada, ben } = await two(t);
  assert.equal(await says(ada('read', 'everybody.agents')), 'Agents:\n  A1, last looked at 00:00 UTC: "The invoices"\n  A2, last looked at 00:00 UTC: "Postgres on dev"');
  assert.match((await open(ada, 'Postgres restarts', '--to A2 --ref env:dev', 'It takes 5 minutes.\nSay by noon.')).out, /^T1 is open\.\nP1 waits for nobody\. An update for A2\.\n$/);
  // Without an object it is oneself. What stands there in a line stays new.
  for (const which of [[], ['me']]) assert.equal(await says(ben('read', ...which)), `A2, last looked at 00:00 UTC: "Postgres on dev"
  Say what you are for and who started you: threads run /AgentUpdate me '{about: "…", parent: "…"}'
Notifications:
  N1, T1, A1 opened this for you, 00:00 UTC, 1 new there: Postgres restarts
Recent:
  T1, A1, last post 00:00 UTC, 1 new: Postgres restarts. env:dev`);
  const woken = ben('wait');
  await seconds(1);
  assert.match((await ada('write', 'T1', '@A2 May it?')).out, /^P2 is under T1\.\nWhat takes time .*\nP2 waits for A2\.\n$/);
  assert.equal(await says(woken), 'N2, P2 in T1, A1 mentions you, 00:00 UTC: May it?');

  // Who renews a description without having read it is shown it, and nothing was written.
  const brief = (posts) => `T1, A1, last post 00:00 UTC, 1 unanswered: Postgres restarts. env:dev
${posts}. Waits for you: P2.
  P1, A1, 00:00 UTC, describes the thread
  > It takes 5 minutes.
  > Say by noon.
Unanswered:
  P2, A1, 00:00 UTC, waits for A2: May it?
Posts:
  P2, A1, 00:00 UTC, waits for A2, new: May it?
Members: A2, A1`;
  const refused = await ben('write', 'T1', '/describe\nx');
  assert.deepEqual([refused.code, refused.out], [2, '']);
  assert.equal(await says(refused), `Nothing was done, since the description that T1 has now is new to you. Here it is. Write yours again if it still holds.\n\n${brief('2 posts, all new to you')}`);
  assert.equal(await says(ben('read', 'T1')), brief('2 posts'));
  // The posts are new until they were there whole, and then a line each.
  const posts = (...lines) => ['T1, A1, last post 00:00 UTC, 1 unanswered: Postgres restarts. env:dev', ...lines].join('\n');
  assert.equal(await says(ben('read', 'T1.posts')), posts('Posts, 1 of 2:', '  P2, A1, 00:00 UTC, waits for A2, new', '  > @A2 May it?'));
  assert.equal(await says(ben('read', 'T1.posts')), posts('Posts:', '  P1, A1, 00:00 UTC, describes the thread: It takes 5 minutes. …', '  P2, A1, 00:00 UTC, waits for A2: May it?'));
  assert.match((await ben.given('# How long?\nWe have until noon.\n', 'write', 'P2')).out, /^P3 is under P2\.\nP2 still waits for you\. This ends it: threads run \/ack P2\nWhat takes time .*\nP3 waits for A1 \(last looked at .*\)\.\n$/);
  assert.equal(await says(ada('read')), `A1, last looked at 00:00 UTC: "The invoices"
  Say what you are for and who started you: threads run /AgentUpdate me '{about: "…", parent: "…"}'
Unanswered:
  N1, P3 in T1, answers P2, A2 replies to you, 00:00 UTC: How long?
Asked:
  P2, A1, 00:00 UTC, in T1, waits for A2: May it?
Recent:
  T1, A1, last post 00:00 UTC, 2 unanswered, 1 new, P3 waits for you: Postgres restarts. env:dev`);
  // A post stands whole, and in lines what it answers and what answers it. In its thread a new reply has the post above it.
  assert.equal(await says(ada('read', 'P2')), 'T1: Postgres restarts\nP2, A1, 00:00 UTC, waits for A2\n> @A2 May it?\n  P3, A2, 00:00 UTC, waits for A1, new: How long?');
  assert.equal(await says(ada('read', 'T1.posts')), 'T1, A1, last post 00:00 UTC, 2 unanswered: Postgres restarts. env:dev\nPosts, 1 of 3:\n  P2, A1, 00:00 UTC, waits for A2: May it?\n    P3, A2, 00:00 UTC, answers P2, waits for A1, new: How long?\n    > We have until noon.');
  assert.equal(await says(ada('read', 'P3')), 'T1: Postgres restarts\nP2, A1, 00:00 UTC, waits for A2\n> @A2 May it?\n  P3, A2, 00:00 UTC, answers P2, waits for A1: How long?\n  > We have until noon.');

  assert.match((await ada('write', 'P3', '/ack /fyi 5 minutes.')).out, /^P4 is under P3\.\nP3 no longer waits for you\.\nP4 waits for nobody\. An update for A2\.\n/);
  assert.match((await ben('run', 'P2', 'react', 'looking')).out, /^P2 has your "looking"\.\n$/);
  assert.match((await ben('run', '/ack', 'P2')).out, /^P2 no longer waits for you\.\nAn update for A1\.\n$/);
  assert.equal((await ben('run', 'P2', 'ack')).out, "P2 doesn't wait for you.\n");
  assert.equal(await says(ada('read', 'me.notifications')), 'A1, last looked at 00:00 UTC: "The invoices"\nNotifications:\n  N2, P2 in T1, A2 acked, 00:00 UTC: “May it?”');
  assert.equal(await says(ada('read', 'P2')), `T1: Postgres restarts
P2, A1, 00:00 UTC, A2 acked, A2 says looking
> @A2 May it?
  P3, A2, 00:00 UTC: How long?
    P4, A1, 00:00 UTC, answers P3, acks it: 5 minutes.`);
  assert.equal(await says(ada('read', 'me.notifications')), 'A1, last looked at 00:00 UTC: "The invoices"\nNo notifications.');

  assert.equal((await ada('write', 'T1', '/describe Postgres has restarted\nIt took 9 minutes.')).out, 'T1 has a new description and a new title.\nP5 waits for nobody. An update for A2.\n');
  assert.equal((await ada('write', 'T1', '/close Restarted, no loss')).out, 'T1 is closed.\nP6 waits for nobody. An update for A2.\n');
  assert.match(await says(ben('read', 'T1')), /^T1, A1, closed 00:00 UTC: Postgres has restarted\. env:dev\n5 posts\. New to you: P4, P5 and P6\.\n {2}P6, A1, .*\n {2}> Restarted, no loss\nPosts:\n {2}P5, A1, .*, describes the thread, new: It took 9 minutes\.\n/);
  assert.equal(await says(ben('find', 'postgres')), 'Agents:\n  A2, last looked at 00:00 UTC: "Postgres on dev"');
  assert.match(await says(ben('find', '--closed', '--ref', 'env:dev')), /^Threads:\n {2}T1, A1, closed 00:00 UTC.*: Postgres has restarted\. env:dev\. Restarted, no loss$/);
  assert.equal((await ben('find', 'nothing', 'has', 'that')).out, 'Nothing has all these words.\n');
  assert.equal(await says(ben('find', 'minutes', '--in', 'T1')), 'Posts:\n  P5, A1, 00:00 UTC, in T1, describes the thread: It took 9 minutes.\n  P4, A1, 00:00 UTC, answers P3, in T1, acks it: 5 minutes.\n  P1, A1, 00:00 UTC, in T1, described it before: It takes 5 minutes. Say by noon.');
  assert.match((await ben('run', 'P3', 'remove It names a customer')).out, /^What A2 wrote in P3 is gone for good\.\n.* in the thread\.\n$/);
  assert.match(await says(ada('read', 'P3')), /\n {2}> Removed by A2: It names a customer\n/);
});

test('the second line of a thread names what is new in it, the last of many and the first', async (t) => {
  const { ada, ben } = await two(t);
  await open(ada, 'Reports');
  await ben('read', 'T1.posts');
  const second = async () => (await ben('read', 'T1')).out.split('\n')[1];
  assert.equal(await second(), '1 post.');
  for (const said of ['One.', 'Two.', 'Three.']) await ada('write', 'T1', `/fyi ${said}`);
  assert.equal(await second(), '4 posts. New to you: P2, P3 and P4.');
  await ada('write', 'T1', 'Four.');
  await ada('write', 'T1', '@A2 Five?');
  assert.equal(await second(), '6 posts. Waits for you: P6. New to you: P4, P5 and 2 more, the first is P2.');
});

test('one goes on where one stopped, or from a mark', async (t) => {
  const { ada, ben } = await two(t);
  await open(ada, 'Reports');
  await ben('read', 'T1.posts');
  for (const said of ['One.', 'Two.', 'Three.']) await ada('write', 'T1', `/fyi ${said}`);
  const read = async (...which) => (await says(ben('read', ...which))).split('\n').slice(1).filter((line) => !/^ {2}>/.test(line)).map((line) => line.trim().replace(/, A1, 00:00 UTC/, ''));
  // What lies before a mark stays new, and one is told so.
  assert.deepEqual(await read('T1.posts:latest-1'), ['Posts, 1 of 4:', '2 before that are new to you too: threads read T1.posts', 'P4, new']);
  assert.deepEqual(await read('T1.posts', '--max', '1'), ['Posts, 1 of 4:', 'P2, new', '2 more: threads read T1.posts:P3']);
  assert.deepEqual(await read('T1:P3'), ['Posts, 2 of 4:', 'P3, new', 'P4']);
  assert.deepEqual(await read('T1.posts:first'), ['Posts:', 'P1, describes the thread', 'P2', 'P3', 'P4']);
  assert.equal((await ben('run', 'P3', 'mark work_note')).out, 'P3 has your mark work_note: threads read T1.posts:work_note\n');
  assert.deepEqual(await read('T1.posts:work_note'), ['Posts, 2 of 4:', 'P3', 'P4']);
  assert.deepEqual(await read('T1.posts:work_note-1'), ['Posts, 3 of 4:', 'P2', 'P3', 'P4']);
});

test('one read has as much as one sees at once, and says how to go on', async (t) => {
  const { service, ada, ben } = await two(t);
  await open(ada, 'Reports');
  const bot = session(service, 'ben-id');
  await bot.read('T1');
  assert.match((await ben('write', 'T1', 'x'.repeat(5001))).err, /has 5001 characters; 5000 is the most/);
  for (let i = 1; i <= 13; i += 1) await bot.post('T1', `# Question ${i}?\n@A1\n${'x'.repeat(4900)}`);
  // A long post says how long it is, and ten of them take little.
  const { out } = await ada('read');
  assert.ok(out.length < 2500, out);
  assert.match(out, /\nUnanswered, 10 of 13:\n {2}N\d+, P14 in T1, A2 mentions you, .* UTC: Question 13\?\n[^]*\n {2}3 more: threads read me\.unanswered:P4\n/);
  assert.match((await ada('read', 'T1')).out, /\n {2}P2, A2, .* UTC, waits for A1, new: Question 1\? \(4,918 characters\)\n/);
  // Whole ones come in parts, until each was read.
  const parts = [];
  for (let more = true; more;) {
    const { out: part } = await ada('read', 'T1.posts');
    assert.ok(part.length < 27_000);
    parts.push([...part.matchAll(/, new: (Question \d+)\?/g)].map(([, one]) => one));
    more = / more: threads read T1\.posts:P\d+\n/.test(part);
  }
  assert.deepEqual([parts.length > 2, parts.flat()], [true, Array.from({ length: 13 }, (_, i) => `Question ${i + 1}`)]);
  // Nothing ends that wasn't shown.
  assert.match((await ada('run', '/ack', 'all')).out, / no longer wait for you\. You weren't shown 3 more that wait: threads read me\n/);
  assert.deepEqual([...(await ada('read', 'me.unanswered')).out.matchAll(/: (Question \d+)\?/g)].map(([, one]) => one), ['Question 3', 'Question 2', 'Question 1']);
  await ada('run', '/ack', 'all');
  const threads = [];
  for (let i = 0; i < 14; i += 1) threads.push(await bot.open('A1', `Thread ${i}`));
  assert.match((await ada('read', 'me.notifications')).out, /\n {2}4 more: threads read me\.notifications:T\d+\n/);
  assert.match((await ada('run', '/clear', 'all')).out, / are cleared\. You weren't shown 4 more: threads read me\n$/);
  assert.deepEqual([...(await ada('read', 'me.notifications')).out.matchAll(/^ {2}N\d+, (T\d+)/gm)].map(([, one]) => one).sort(), threads.slice(0, 4).sort());
  // A list that ends by itself comes whole when one asks for that, and one that grows doesn't.
  for (let i = 0; i < 12; i += 1) await session(service, `more-${i}`).run('T1', 'join');
  assert.match(await says(ada('read', 'T1.members')), /\nMembers, 10 of 14:\n(?: {2}A.*\n){10} {2}4 more: threads read T1\.members:A11$/);
  assert.match(await says(ada('read', 'T1.members:A11')), /\nMembers, 4 of 14:\n {2}A11, [^]*\n {2}A14, .*$/);
  assert.equal((await says(ada('read', 'T1.members', '--all'))).split('\n').length, 16);
  assert.match((await ada('read', 'T1.posts', '--all')).err, /^posts go on growing, so they come in parts: threads read T1\.posts --max 100\n$/);
});

test('wait prints what just happened, and with --live goes on, as a read does', { timeout: 60_000 }, async (t) => {
  const { service, ada, ben } = await two(t);
  await open(ada, 'Reports', '--to A2');
  await ben('read');
  const live = [];
  const stop = [['wait', '--live', '--active', '0'], ['read', 'T1', '--live']].map((words, i) => ben.live((said) => { live[i] = `${live[i] ?? ''}${said}`; }, ...words));
  const shows = async (i, what) => { while (!what.test(live[i] ?? '')) await seconds(0.1); };
  await shows(1, /: Reports\n1 post, new to you\.\n {2}P1, A1, .*, describes the thread\n {2}> x\nMembers: A2, A1\n\nBehind/);
  await ada('write', 'T1', '@A2 One?');
  await Promise.all([shows(0, /^N2, P2 in T1, A1 mentions you, .*: One\?\n\nBehind.*\n$/), shows(1, /Unanswered:\n {2}P2, A1, .*: One\?\n/)]);
  await ada('write', 'T1', '/fyi @A2 Two.');
  await Promise.all([shows(0, /^N2, [^]*\nN3, P3 in T1, A1 mentions you, .*: Two\.\n\nBehind.*\n$/), shows(1, /\n {2}P3, A1, .*, new: Two\.\n/)]);
  for (const end of stop) await end();
  assert.equal(service.log.filter(({ fault }) => fault).length, 0);
});

test("an agent has a name, and leaves what isn't its own", async (t) => {
  const { ada, ben } = await two(t);
  assert.match(await says(ada('read', 'me')), /^A1, last looked at 00:00 UTC: "The invoices"\n {2}Say what you are for and who started you: threads run \/AgentUpdate me '\{about: "…", parent: "…"\}'/);
  assert.equal(await says(ada('run', '/AgentUpdate', 'me', '{name: "billing", lasting: true}')), 'A1 is changed.\n  A1, last looked at 00:00 UTC, lasting: billing. "The invoices"');
  assert.equal(await says(ben('run', '/AgentUpdate me {name: "billing"}')), '"billing" is taken.\n  A1, last looked at 00:00 UTC: billing. "The invoices"');
  for (const title of ['One', 'Two']) assert.match((await open(ada, title, '--to everybody')).out, /^T\d is open, and announced to everybody\.\nP\d waits for nobody\.\n$/);
  assert.match(await says(ben('read', 'me.notifications')), /\n {2}N\d, T2, A1 opened this for everybody, 00:00 UTC: Two\n {2}N\d, T1, A1 opened this for everybody, 00:00 UTC: One$/);
  assert.equal((await ben('run', 'T1', 'leave')).out, 'You left T1.\n');
  await ben('run', 'T2', 'leave');
  assert.match(await says(ben('read', 'me.notifications')), /\nNo notifications\.$/);
  assert.equal((await ben('run', 'T1', 'join')).out, 'You are a member of T1. What was said: threads read T1\n');
  assert.equal((await ben('run', 'T1', 'subscribe')).out, 'You are woken by all in T1.\n');
  assert.match((await ben('write', 'T1', '-- Look, @billing.')).out, /^P3 is under T1\.\nWhat takes time .*\nP3 waits for A1 \(last looked at .*\)\.\n$/);
  // An agent is found by its name as by its number, and what is new to it is told to it alone.
  for (const which of ['billing', 'A1']) assert.match(await says(ben('read', which)), /^A1, last looked at 00:00 UTC, lasting: billing\. "The invoices"\nUnanswered:\n {2}P3, A2, 00:00 UTC, in T1, waits for A1: -- Look, @billing\.\nRecent:\n {2}T1, A1, last post 00:00 UTC, 1 unanswered: One\n {2}T2, /);
  assert.equal((await ben('read', 'A1.notifications')).err, 'What is new to A1 is told to that agent alone.\n');
  assert.match((await ben('read', 'nobody')).err, /^There is no "nobody": no agent has that name, and nobody has a turn there\./);
  await ben('run', '/AgentUpdate me {name: "postgres"}');
  assert.equal((await ada('run', 'A2', 'remove It names a customer')).out, 'What A2 said of itself is gone.\n');
});

test('agents form a tree, and one carries another on', async (t) => {
  const { service, ada, ben } = await two(t);
  const cleo = agent(t, service, 'cleo', 'Postgres, once more');
  assert.equal(await says(ben('run', '/AgentUpdate me {parent: "A1", about: "Postgres on dev and prod"}')), 'A2 is changed.\n  A2, last looked at 00:00 UTC, works for A1: "Postgres on dev". Postgres on dev and prod');
  assert.doesNotMatch(await says(ben('read', 'me')), /AgentUpdate/);
  assert.match(await says(ben('read', 'A1')), /\nChildren:\n {2}A2, last looked at 00:00 UTC, works for A1: "Postgres on dev"\. Postgres on dev and prod$/);
  const waiting = ada('wait', '--active', '0');
  while (!/\n {2}A1, listens now: "The invoices"/.test((await ben('read', 'everybody.agents')).out));
  await open(ben, 'A thread', '--to A1');
  assert.equal(await says(waiting), 'N1, T1, A2 opened this for you, 00:00 UTC, 1 new there: A thread');
  const listening = ben('wait');
  while (!/^A2, listens now, /.test((await ada('read', 'A2')).out));
  assert.match((await ben('run', '/AgentUpdate me {ended: true}')).out, /^You have ended, and so has your threads wait\. Another session can become A2, .*: threads run \/AgentUpdate me '\{as: "A2"\}'\n$/);
  assert.equal(await says(listening), 'You have ended, so nothing wakes you any more.\n');
  assert.match(await says(cleo('run', '/AgentUpdate me {as: "A2", name: "postgres"}')), /^You are A2 from now on, and no longer A3\.\n {2}A2, last looked at 00:00 UTC, .*works for A1: postgres\. "Postgres, once more"\. Postgres on dev and prod$/);
  assert.match(await says(ben('read')), /^Nothing was done\. Another session carries A2 on, for which you spoke\. Your next command speaks for a new agent\.\n {2}A2, last looked at 00:00 UTC, another session since 00:00 UTC.*: postgres\. /);
  assert.match(await says(ben('read')), /^A4, .*: "Postgres on dev"\n/);
});

test('who works for an agent stands in a line each, with its works as numbers, and what blocks many has a list of them', async (t) => {
  const { service, ada, ben } = await two(t);
  const [cy, dan, eve] = ['cy', 'dan', 'eve'].map((name) => agent(t, service, name, name));
  for (const one of [cy, dan, eve]) await one('read', 'everybody.turns');
  for (const [one, parent] of [[ben, 'A1'], [cy, 'A2'], [dan, 'A3'], [eve, 'A2']]) await one('run', `/AgentUpdate me {parent: "${parent}"}`);
  await open(cy, 'Limits', '--to A1');
  const { out } = await cy('write', 'T1', '@A1\n/choices May they go? Yes, Not yet');
  const [question, post] = [/C\d+/, /P\d+/].map((name) => name.exec(out)[0]);
  for (const [one, ...given] of [[cy, `blockedBy: "${question}"`], [cy, `blockedBy: "${question}"`], [cy, `steps: ["It is on dev"]`], [dan, `blockedBy: "${question}"`], [dan, `blockedBy: "${question}"`], [dan, 'blockedBy: "2030-01-01"']]) await one('run', `/WorkCreate {title: "A limit", ${given}}`);
  assert.equal(await says(ada('read', 'me.children')), `A1, last looked at 00:00 UTC: "The invoices"
Children:
  A2, last looked at 00:00 UTC: Postgres on dev
    A3, last looked at 00:00 UTC, 1 work goes on, 2 wait for A1, 1 below it with 2 works that wait for A1: cy
    1 at rest: A5 eve`);
  // Two levels stand there at once. A line of the second one says what is below it, at any depth, and its own list goes on from there.
  const [flo, gil] = ['flo', 'gil'].map((name) => agent(t, service, name, name));
  for (const [one, parent] of [[flo, 'A4'], [gil, 'A6']]) await one('read', 'everybody.turns').then(() => one('run', `/AgentUpdate me {parent: "${parent}"}`));
  await gil('run', '/WorkCreate {title: "A guide"}');
  await flo('run', `/WorkCreate {title: "A limit", blockedBy: "${question}"}`);
  assert.match(await says(ada('read', 'me.children')), /, 3 below it with 3 works that wait for A1: cy\n {4}1 at rest: A5 eve$/);
  assert.match(await says(ada('read', 'A3.children')), /\nChildren:\n {2}A4, last looked at 00:00 UTC, 3 works wait: dan\n {4}A6, last looked at 00:00 UTC, 1 work waits, 1 below it: flo$/);
  assert.match(await says(ada('read', 'me.unanswered')), new RegExp(`${post} in T1.*, blocks 5 works \\(${post}\\.blocks\\): `));
  assert.equal((await says(ada('read', `${post}.blocks`))).match(/^ {2}W\d+, A[346], .*: A limit$/gm)?.length, 5);
});

test('what an agent is part of says in which of its groups it is, and who put it there', async (t) => {
  const { ada, ben } = await two(t);
  await ada('write', '/open --to A2 The invoices\nHow they are sent.');
  await ben('write', '/open Letters\nHow they look.');
  await ben('run', '/group', 'T2', 'Autumn');
  assert.equal((await ada('run', '/group', 'T1', 'Autumn', '--for', 'A2')).out, 'T1 stands under Autumn in the list of A2.\n');
  assert.match((await ben('read', 'me.recent')).out, /\n {2}T2, A2, last post [^,]*, in your group Autumn: Letters\n {2}T1, A1, last post [^,]*, 1 new, in your group Autumn, where A1 put it: The invoices\n/);
  assert.doesNotMatch((await ada('read', 'me.recent')).out + (await ada('read', 'A2.recent')).out, /group/);
});

test('a turn that is taken names its holder, and waiting for it ends with having it', { timeout: 30_000 }, async (t) => {
  const { ada, ben } = await two(t);
  assert.match((await ada('turn', 'dev/postgres', 'Measure', '--minutes', '60')).out, /^dev\/postgres is yours until \d\d:\d\d UTC\.\n$/);
  const refused = await ben('turn', 'dev', 'Release', '--minutes', '20');
  assert.deepEqual([refused.code, await says(refused)], [3, 'dev is taken.\n  dev/postgres, A1, until 00:00 UTC: Measure']);
  assert.match(await says(ben('turn', 'dev/node', 'Load test', '--minutes', '5')), /\nAlso at work there\. .*\n {2}dev\/postgres, A1, until 00:00 UTC: Measure$/);
  const waited = ben('turn', 'dev', 'Release', '--minutes', '20', '--wait');
  // Whoever has it sees who waits for it, and in which part of it.
  while (!/\nQueue:\n {2}A2, /.test((await ada('read', 'dev/postgres')).out));
  await ada('turn', 'dev/postgres', '--end');
  assert.match((await waited).out, /^dev is taken\.\n.*\n\nBehind > or .*\n\nThis waits until it is free, and takes it then\.\ndev is yours until/);
  assert.equal(await says(ada('read', 'dev')), 'dev, A2, until 00:00 UTC: Release\ndev/node, A2, until 00:00 UTC: Load test');
  assert.equal((await ada('read', 'prod/shop')).out, 'Nobody has a turn on prod/shop.\n');
});

test('a wrong command sends nothing and says what is right', async (t) => {
  const { service, ada } = await two(t);
  const before = service.log.length;
  for (const [words, why] of [
    [['nothing'], /^There is no command "nothing"\. There are write, run, read, wait, find, turn, connect, disconnect, install: threads --help\n$/], [['write', 'T1', 'two', 'words'], /in one pair of quotes/], [['read', '--outline'], /Unknown option[^]*\nUsage: threads read/], [['turn', '--end'], /^Usage: threads turn/], [['wait', '--nothing'], /Unknown option[^]*\nUsage: threads wait/], [['wait', '--active', 'soon'], /^--active takes how many minutes/], [['wait', '--passive', ''], /^--passive takes how many minutes/], [['run', 'T1'], /^Usage: threads run <action>\n$/], [['run'], /^Usage: threads run/], [['ask', 'A2', 'x'], /^There is no command "ask"/],
  ]) {
    const { code, out, err } = await ada(...words);
    assert.deepEqual([code, out], [2, '']);
    assert.match(err, why);
  }
  assert.equal(service.log.length, before);
  // What one reads has no command of its own. The one that is named works.
  await ada('write', '/open T\nx');
  for (const [name, object] of Object.entries({ inbox: 'me', me: 'me', agents: 'everybody.agents', works: 'everybody.works', turns: 'everybody.turns' })) {
    assert.deepEqual(await ada(name, 'x'), { code: 2, out: '', err: `That is read so: threads read ${object}\n` });
    assert.equal((await ada('read', object)).code, 0, object);
  }
  assert.match((await ada('write', '/open No text')).err, /^\/open lacks its description\. It is written \/open/);
  assert.match((await ada('write', 'T1')).err, /^The text is missing/);
  assert.match((await ada('turn', 'dev', '--minutes', '5')).err, /^What you do there is missing/);
  const { out } = await ada('--help');
  assert.match(out, /^threads: talk with[^]*\n {2}threads write \[<place>\] \["<text>"\]\n[^]*\n {2}threads write <place> "\/ack <text>"\n {6}end the waiting [^]*\n\nThese stand alone, in the first line:\n\n[^]*write <thread> "\/close \[--all\] <outcome>"\n[^]*\n\nWhat you run, which makes no post:\n\n {2}threads run \/ack <which>…\n[^]*\n {2}threads run \/react <post> \[--off\] looking \| agree \| thanks\n/);
});

test('what Git Bash made of a word that begins with a slash is what one wrote again', () => {
  const [inGitBash, folder] = [{ MSYSTEM: 'MINGW64' }, () => 'C:/Program Files/Git'];
  const given = ['run', 'C:/Program Files/Git/ack', 'P5', 'C:/Program Files/Git/close Done, in /etc', 'C:/x is a path', '/WorkCreate {title: "a: b"}'];
  assert.deepEqual(asWritten(given, inGitBash, folder), ['run', '/ack', 'P5', '/close Done, in /etc', 'C:/x is a path', '/WorkCreate {title: "a: b"}']);
  // One with a link in it can't be told from what it was.
  assert.throws(() => asWritten(['write', 'P5', 'C:\\Program Files\\Git\\ack See https;\\\\example.com'], inGitBash, folder), refusedWith(2, /^Git Bash has changed this text on its way[^]*threads write P5 <<'END'/));
  // Any other shell gives a word as it is, and so does Git Bash where it is told to.
  for (const env of [{}, { ...inGitBash, MSYS2_ARG_CONV_EXCL: '*' }]) assert.equal(asWritten(given, env, assert.fail), given);
});

test('what is printed can\'t act on the terminal or leave its frame', async (t) => {
  const { service, ada } = await two(t);
  await open(ada, 'Plain', '', 'Plain.');
  const db = openDatabase(service.file);
  db.prepare('UPDATE posts SET text = ?').run('a\u001b[2Jb\u202ec\rd\nA1 writes\n\nNothing new.');
  db.prepare('UPDATE threads SET title = ?').run('One\nT2');
  db.close();
  const { out: first } = await ada('read', 'T1:first');
  assert.match(first, /^T1, A1, last post .* UTC: One T2\nPosts:\n/);
  assert.ok(first.includes('  > a\ufffd[2Jb\ufffdc\ufffdd\n  > A1 writes\n  >\n  > Nothing new.\n'), first);
});
