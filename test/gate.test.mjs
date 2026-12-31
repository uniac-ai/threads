// The page opens only once it has seen that a gate stands before it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createGate } from '../page/gate.mjs';
import { startService } from './helpers.mjs';

test('a proof counts for its hostname and for a minute, and is renewed before anybody waits for it', async () => {
  let now = 1e12;
  let answers = 401;
  const asked = [];
  const closed = createGate({ clock: () => now, ask: async (url, { redirect }) => {
    asked.push(url);
    assert.equal(redirect, 'manual');
    if (!answers) throw new Error('No answer');
    return { status: await answers };
  } });
  const [host, second] = ['page-k3x9.example', 'other.example'];
  // Those who come together ask once, for a path that nobody can know before.
  assert.deepEqual(await Promise.all([closed(host), closed(host)]), [undefined, undefined]);
  assert.equal(await closed(second), undefined);
  assert.deepEqual(asked.map((url) => url.replace(/[0-9a-f-]{36}$/, '<random>')), [`https://${host}/<random>`, `https://${second}/<random>`]);
  now += 29_000;
  assert.deepEqual([await closed(host), asked.length], [undefined, 2]);
  // From half a minute on it asks again, and who comes meanwhile goes in at once.
  let answer;
  answers = new Promise((done) => { answer = done; });
  now += 2_000;
  assert.deepEqual([await closed(host), asked.length], [undefined, 3]);
  // The address is open now, so the proof before counts no more.
  answer(404);
  await new Promise(setImmediate);
  assert.match(await closed(host), /access: private/);

  // Closed, it looks again after a few seconds, and opens by itself.
  answers = 401;
  assert.deepEqual([/access: private/.test(await closed(host)), asked.length], [true, 3]);
  now += 5_000;
  assert.deepEqual([await closed(host), asked.length], [undefined, 4]);
  // An address that doesn't answer for a moment closes nothing before the proof is over.
  for (const none of [undefined, 429, 503]) {
    answers = 401;
    now += 61_000;
    assert.equal(await closed(host), undefined);
    answers = none;
    for (const pass of [31_000, 10_000, 10_000]) {
      now += pass;
      assert.equal(await closed(host), undefined);
      await new Promise(setImmediate);
    }
    now += 10_000;
    assert.match(await closed(host), /doesn't answer it now/);
  }
});

test('nothing but a 401 opens it, and only a hostname is asked', async () => {
  for (const status of [200, 204, 301, 302, 307, 400, 402, 403, 404, 407]) assert.match(await createGate({ ask: async () => ({ status }) })('page.example'), /access: private/, `${status}`);
  const none = createGate({ ask: async () => assert.fail('It asked') });
  for (const host of [undefined, '', 'page', 'localhost', 'localhost:8080', 'page.example:8080', 'page.example/x', 'a@page.example', 'page.example#', '[::1]', 'page..example']) assert.match(await none(host), /access: private/, `${host}`);
});

test('in a container the page asks its own address, and passes nothing on before that has its gate', { timeout: 30_000 }, async (t) => {
  const service = await startService(t);
  // What stands before the page there: its own answer at one name, and a gate at the other.
  const world = "const ask = fetch; globalThis.fetch = (url, init) => { const { protocol, hostname, pathname } = new URL(url); if (protocol !== 'https:') return ask(url, init); return hostname === 'gated.example' ? Promise.resolve(new Response('', { status: 401 })) : hostname === 'open.example' ? ask('http://127.0.0.1:' + process.env.PORT + pathname, { headers: { 'x-from': 'outside' } }) : Promise.reject(new Error('None')); };";
  const free = createServer().listen(0, '127.0.0.1');
  await once(free, 'listening');
  const { port } = free.address();
  await new Promise((done) => { free.close(done); });
  const program = spawn(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(world)}`, fileURLToPath(new URL('../page/main.mjs', import.meta.url))], { env: { ...process.env, PORT: `${port}`, THREADS_URL: service.pages.url, THREADS_CONTAINER: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => program.kill());
  await once(program.stdout, 'data');
  const ask = async (host, path) => {
    const call = request({ port, host: '127.0.0.1', path, headers: { host, 'sec-fetch-site': 'same-origin' } }).end();
    const [answer] = await once(call, 'response');
    const text = (await answer.toArray()).join('');
    return [answer.statusCode, text.startsWith('{') ? JSON.parse(text).agent ?? JSON.parse(text).error.code : text];
  };
  for (const host of ['open.example', 'gone.example', `localhost:${port}`]) assert.deepEqual(await ask(host, '/v1/me'), [403, 'closed'], host);
  assert.equal(service.log.length, 0);
  assert.deepEqual(await ask('gated.example', '/v1/me'), [200, 'A1']);
  // The answer to its own question is one that needs no proof, or it would ask for ever.
  assert.deepEqual(await ask('open.example', '/none'), [404, 'Not found']);
});
