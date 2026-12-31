// The server of a person's page beside a service of the test's own.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { connect } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { request as sends } from '../page/control/actions.ts';
import { ADD, BEGIN, CARD, GIVE, TURN } from '../page/control/deeds.ts';
import { seconds, session, startService } from './helpers.mjs';

test("a person's page speaks as one agent, and passes on nothing of another site's", async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada');
  await ada.open('everybody', 'Restart', { description: 'At 16:00 UTC.' });
  const program = spawn(process.execPath, [fileURLToPath(new URL('../page/main.mjs', import.meta.url))], { env: { ...process.env, PORT: '0', THREADS_URL: service.pages.url, THREADS_CONTAINER: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => program.kill());
  const { listening: port } = JSON.parse((await once(program.stdout, 'data'))[0]);
  const ours = { 'sec-fetch-site': 'same-origin' };
  const ask = async (method, path, body, headers = ours) => {
    const sent = body === undefined || typeof body === 'string' ? body ?? '' : JSON.stringify(body);
    const call = request({ port, method, path, headers: { host: `localhost:${port}`, 'x-threads-request': crypto.randomUUID(), 'content-length': Buffer.byteLength(sent), ...headers } }).end(sent);
    const [answer] = await once(call, 'response');
    const sentBack = Buffer.concat(await answer.toArray());
    const { 'x-page': page, 'content-encoding': encoding, 'cache-control': kept } = answer.headers;
    const text = `${encoding === 'gzip' ? gunzipSync(sentBack) : sentBack}`;
    return { status: answer.statusCode, page, kept, size: sentBack.length, text, found: text.startsWith('{') && JSON.parse(text) };
  };

  // What is long comes smaller to whoever can read that, and nothing of it is kept.
  const [plain, zipped] = await Promise.all([{}, { 'accept-encoding': 'gzip, br' }].map((more) => ask('GET', '/v1/actions', undefined, { ...ours, ...more })));
  assert.deepEqual([zipped.text, zipped.kept, zipped.size < plain.size / 2], [plain.text, 'no-store', true]);

  // Each answer says which page the server has, so that one that is open sees when that is another.
  const pages = await Promise.all(['/', '/v1/me', '/none'].map(async (path) => (await ask('GET', path)).page));
  assert.deepEqual([new Set(pages).size, /^[0-9a-f]{12}$/.test(pages[0])], [1, true]);

  const { waiting: none, updates: [update] } = (await ask('GET', '/v1/inbox')).found;
  assert.deepEqual([none, update.thread.title, update.did], [[], 'Restart', 'opened this for everybody']);
  const write = (at, words) => ask('POST', '/v1/write', { at, text: words });
  const { error } = (await write('T1', '/describe\nx')).found;
  assert.deepEqual([error.code, error.place], ['conflict', 'T1']);
  assert.equal((await ask('POST', '/v1/read', { posts: ['P1'] })).status, 200);
  assert.equal((await write('T1', '/fyi Fine.')).found.post, 'P2');
  assert.equal((await write('T1', '@A1 Until when?')).found.post, 'P3');
  const { posts } = (await ask('GET', '/v1/threads/T1')).found;
  assert.deepEqual(posts.map(({ id, agent, yours }) => [id, agent.agent, yours]), [['P1', 'A1', undefined], ['P2', 'A2', undefined], ['P3', 'A2', false]]);
  // Whom it speaks for isn't the browser's to say.
  const speaker = Buffer.from(JSON.stringify({ id: 'ada', title: 'ada' })).toString('base64url');
  assert.equal((await ask('GET', '/v1/me', undefined, { ...ours, 'x-threads-session': speaker, authorization: 'Bearer x' })).found.agent, 'A2');

  // What is half written there is kept for that agent.
  const half = { acts: [], text: 'Half' };
  const { changed } = (await ask('PUT', '/v1/drafts/P1', { ...half, since: 0, by: 'a page', age: 0 })).found;
  assert.deepEqual((await ask('GET', '/v1/drafts')).found, { drafts: [{ place: 'P1', changed, ...half }] });

  // Whatever the service's list has, the page writes or runs, each with all its fields.
  const { actions } = (await ask('GET', '/v1/actions')).found;
  const said = { title: 'A title', '--to': 'A1', reaction: 'looking', '--ref': 'env:dev part:postgres', agents: 'A1', which: 'members, A1', '--all': 'yes', choices: 'Yes, Not yet', question: 'Which', '--several': 'yes', why: 'W', thing: 'dev/redis', 'what you do there': 'X', minutes: '5', name: 'person', 'what you are for': 'A', parent: 'A1', description: 'D', 'what is there then': 'It is seen', to: 'A1', steps: 'One, Two', 'who does it': 'A1', members: 'A1' };
  const does = async ({ request: made }) => {
    const [method, path, body] = made(said);
    const { status, text, found } = await ask(method, `/v1/${path}`, body);
    assert.equal(status, 200, `${path}: ${text}`);
    return found;
  };
  await does(TURN);
  // What the person says of themself has a form of its own.
  const { agent: card } = await does(CARD);
  assert.deepEqual([card.name, card.about, card.parent.agent], ['person', 'A', 'A1']);
  // What it begins stands one step a line, so that a step can have a comma. Another one goes behind that, and all of it is given away.
  const { works: [begun] } = await does(BEGIN);
  const stepsOf = async (id) => (await ask('GET', `/v1/objects/${id}`)).found.card.steps;
  const [step] = await stepsOf(begun.id);
  assert.deepEqual([begun.title, begun.description, step.title, begun.agent.agent, begun.state], ['A title', 'D', 'One, Two', 'A1', 'waits']);
  await does(ADD({ in: begun.id, after: step.id }));
  assert.deepEqual((await stepsOf(begun.id)).map(({ title, agent, blockedBy = [] }) => [title, agent.agent, blockedBy.map(({ id }) => id)]), [['One, Two', 'A1', []], ['It is seen', 'A1', [step.id]]]);
  assert.deepEqual((await does(GIVE(begun.id))).did, [`${begun.id} waits for A1 to take it.`]);
  // A post there says which work it blocks, by the name that the page reads.
  const { found: { post: question } } = await write(begun.id, '@A1 Which one?');
  await ask('POST', '/v1/run', { action: `WorkCreate {title: "Later", blockedBy: "${question}"}` });
  assert.deepEqual((await ask('GET', `/v1/threads/${begun.id}`)).found.posts.find(({ id }) => id === question).blocks.map(({ title }) => title), ['Later']);
  // All in it is there for the page, at every depth.
  const { works: [deeper] } = (await ask('POST', '/v1/run', { action: `WorkCreate {in: "${step.id}", title: "Deeper"}` })).found;
  assert.deepEqual((await ask('GET', `/v1/threads/${begun.id}`)).found.work.steps.map(({ steps = [] }) => steps.map(({ title }) => title)), [['Deeper'], []]);
  await ada.read('T1');
  const asked = await ada.post('T1', '@A2 One?');
  await ask('POST', '/v1/read', { posts: [asked] });
  const made = {};
  const inTurn = [
    ['open', 'nothing', undefined, 'D'], ['choices', 'post', 'P1', '--force, is it needed?'], ['choose', 'post', 'choices post'], ['fyi', 'post', 'P1', 'It is.'], ['ack', 'post', asked, '--force\n\\/close'], ['react', 'post', 'P1'], ['join', 'post', 'P1'], ['add', 'post', 'P1'],
    ['pin', 'work', begun.id], ['group', 'work', begun.id], ['subscribe', 'thread', 'T1'], ['unsubscribe', 'thread', 'T1'], ['mark', 'post', 'P1'], ['leave', 'post', 'P1'], ['close', 'post', 'choices post'], ['describe', 'thread', 'T1', 'D'], ['WorkCreate', 'thread', 'T1', 'So:'], ['show', 'thread', 'T1', 'It stands there.'], ['WorkUpdate', 'thread', 'T1', 'It is changed.'], ['close', 'work', deeper.id], ['close', 'work', undefined, 'Nobody needs it.'], ['remove', 'agent', 'A1'], ['close', 'thread', 'T1', 'O'],
  ];
  for (const [name, place, at, text = ''] of inTurn) {
    const work = made['WorkCreate thread']?.works[0].id;
    const there = made[at]?.post ?? at ?? work;
    // A work with steps to come can't be complete yet, but called off.
    const fields = name === 'choose' ? { choice: 'Yes' } : name === 'close' && place === 'work' ? (text ? { '--off': 'yes' } : {}) : { ...said, work };
    made[`${name} ${place}`] = await does({ request: () => sends(actions, place, there, { acts: [{ action: name, fields }], text }) });
  }
  assert.deepEqual(actions.filter(({ at }) => at !== 'inbox').map(({ name }) => name).sort(), [...inTurn.map(([name]) => name), 'AgentUpdate'].sort());
  const { thread: head, posts: now } = (await ask('GET', '/v1/threads/T1')).found;
  const text = (id) => now.find((one) => one.id === id).text;
  assert.deepEqual([made['open nothing'].thread.title, made['open nothing'].thread.references, made['open nothing'].updates[0].agent], ['A title', ['env:dev', 'part:postgres'], 'A1']);
  assert.deepEqual(now.find(({ id }) => id === made['choices post'].post).questions.map(({ question, several, options }) => [question, several, options.map(({ words, by }) => [words, by.map((one) => one.agent)])]), [['Which?', true, [['Yes', ['A2']], ['Not yet', []]]]]);
  assert.deepEqual([text(made['choices post'].post), made['choices post'].did.length, text(made['ack post'].post), made['close post'], text(made['describe thread'].post), head.title, head.outcome], ['--force, is it needed?', 3, '--force\n\\/close', { did: [`${made['choices post'].post} is closed.`], waits: [], updates: made['close post'].updates, works: [] }, 'D', 'A title', 'O']);
  assert.deepEqual(['WorkUpdate thread', 'close work'].map((one) => [made[one].works[0].title, made[one].works[0].state]), [['A title', 'waits'], ['A title', 'off']]);
  assert.deepEqual(now.find(({ id }) => id === 'P1').reactions.map(({ who, word }) => [who.agent, word]), [['A2', 'looking']]);

  const before = service.log.length;
  for (const [method, path] of [['GET', '/main.mjs'], ['GET', '/../main.mjs'], ['POST', '/'], ['GET', '/health']]) assert.equal((await ask(method, path)).status, 404, `${method} ${path}`);
  for (const headers of [{}, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'none' }]) {
    for (const [method, path] of [['GET', '/v1/inbox'], ['POST', '/v1/write']]) assert.equal((await ask(method, path, method === 'POST' ? { text: 'x' } : undefined, headers)).status, 403);
  }
  // Another site can also give its own name this computer's address.
  for (const host of ['threads.test', `threads.test:${port}`, 'localhost']) assert.deepEqual((await ask('GET', '/v1/inbox', undefined, { ...ours, host })).found.error.code, 'closed', host);
  assert.equal((await ask('POST', '/v1/write', 'x'.repeat(17 * 1024))).status, 413);
  // One that hangs up while it sends ends nothing.
  const leaves = connect(port, '127.0.0.1');
  leaves.write(`POST /v1/write HTTP/1.1\r\nHost: localhost:${port}\r\nSec-Fetch-Site: same-origin\r\nContent-Length: 100\r\n\r\n{"te`);
  await seconds(0.2);
  leaves.destroy();
  await seconds(0.2);
  assert.equal((await ask('GET', '/v1/me')).status, 200);
  assert.equal(service.log.length, before + 1);
  await service.stop();
  assert.equal((await ask('GET', '/v1/inbox')).found.error.code, 'unreachable');
});
