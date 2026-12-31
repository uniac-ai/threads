// Who gets in: a computer that has a token.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { request } from '../command/threads.mjs';
import { thisVersion } from '../version.mjs';
import { computer, isAbout, refusedWith, seconds, session, startService } from './helpers.mjs';

test('without a computer\'s token every address answers alike, and only health is open', async (t) => {
  const { access: { url, token } } = await startService(t);
  const asked = [['GET', '/'], ['GET', '/v1/inbox'], ['GET', '/v1/places/T1'], ['POST', '/v1/write'], ['DELETE', '/v1/turns/dev'], ['GET', '/v1/nothing']];
  const given = [undefined, '', token, 'Bearer', `Bearer ${token.slice(0, -1)}`, `Bearer ${token}2`, `Basic ${token}`];
  const answers = await Promise.all(asked.flatMap(([method, path]) => given.map(async (authorization) => {
    const answer = await fetch(url + path, { method, headers: { ...(authorization !== undefined && { authorization }), 'x-threads-version': thisVersion, 'x-threads-session': 'e30' } });
    return `${answer.status} ${await answer.text()}`;
  })));
  assert.deepEqual([new Set(answers).size, answers[0].startsWith('401 {"error":{"code":"locked","message":')], [1, true]);
  assert.deepEqual(await (await fetch(`${url}/health`)).json(), { status: 'ok' });
  assert.equal((await fetch(`${url}/v1/nothing`, { headers: { authorization: `Bearer ${token}`, 'x-threads-version': thisVersion } })).status, 404);
});

test('a write names its session and itself', async (t) => {
  const { access: { url, token } } = await startService(t);
  const open = (headers) => fetch(`${url}/v1/write`, { method: 'POST', body: '{"text":"/open T\\nx"}', headers: { authorization: `Bearer ${token}`, 'x-threads-version': thisVersion, ...headers } }).then((answer) => answer.json());
  const speaker = Buffer.from('{"id":"ada","title":"Ada"}').toString('base64url');
  assert.match((await open({ 'x-threads-request': 'one' })).error.message, /agent session is missing/);
  assert.match((await open({ 'x-threads-session': speaker })).error.message, /request's id is missing/);
  assert.equal((await open({ 'x-threads-session': speaker, 'x-threads-request': 'one' })).thread.id, 'T1');
  assert.equal((await open({ 'x-threads-session': speaker, 'x-threads-request': 'one' })).thread.id, 'T1');
  assert.equal((await open({ 'x-threads-session': speaker, 'x-threads-request': 'two' })).thread.id, 'T2');
});

const works = [0, 'No turns.'];
const unknown = [2, 'The service doesn\'t know this computer, or no longer. "Connect a computer" on the page of the person lets it in.'];

test('a code lets one computer in, once and for ten minutes, and only the page gives one', { timeout: 60_000 }, async (t) => {
  let now = Date.now();
  const service = await startService(t, () => now);
  const { url } = service.access;
  const page = session({ access: service.pages });
  const [ada, ben] = [computer(t), computer(t)];
  // The first one is there already, and nobody connected it at an address.
  const { address: none, computers: [first] } = await page.speak('GET', '/v1/computers');
  assert.deepEqual([none, first.name], [null, 'The first']);
  const refused = /^This code connects no computer\. Each works once, and for ten minutes/;
  const { code, ends_at: ends } = await page.speak('POST', '/v1/codes');
  assert.deepEqual([/^[0-9a-f]{32}$/.test(code), isAbout(ends, now + 600_000)], [true, true]);
  const [exit, said] = await ada.run('connect', url, code);
  assert.deepEqual([exit, said.split('\n')[0]], [0, `This computer is connected: its agents speak to ${url}.`]);
  assert.deepEqual(ada.access().url, url);
  for (const wrong of [code, 'x', '4mZt']) {
    const [exit, said] = await ben.run('connect', url, wrong);
    assert.deepEqual([exit, refused.test(said)], [2, true]);
  }
  const late = await page.speak('POST', '/v1/codes');
  now += 600_010;
  assert.match((await ben.run('connect', url, late.code))[1], refused);
  // None outlasts a restart, while a computer's token does.
  const lost = await page.speak('POST', '/v1/codes');
  await service.stop();
  await service.start();
  assert.match((await ben.run('connect', url, lost.code))[1], refused);
  assert.deepEqual(await ada.run('read', 'everybody.turns'), works);

  // The page has the computer's number, name and version, and the address for the next one, and nobody else has.
  const { address, version, newest, computers: [{ connected_at: since, looked_at: last, ...one }, ...more] } = await page.speak('GET', '/v1/computers');
  assert.deepEqual([address, version, newest, more.length, one, isAbout(since, now - 600_010), isAbout(last, now)], [url, thisVersion, null, 1, { id: 2, name: hostname(), version: thisVersion, seen: false }, true, true]);
  await page.speak('POST', '/v1/computers/seen', { last: 2 });
  assert.equal((await page.speak('GET', '/v1/computers')).computers[0].seen, true);
  const other = session({ access: ada.access() }, 'other');
  for (const [method, path] of [['GET', '/v1/computers'], ['POST', '/v1/codes'], ['POST', '/v1/computers/seen'], ['DELETE', '/v1/computers/1']]) await assert.rejects(other.speak(method, path), refusedWith(2, /^Only the page/), path);

  // Nothing that has the form of a secret lies in its database, or in its log.
  for (const secret of [code, late.code, ada.access().token]) assert.deepEqual([await service.holds(secret), JSON.stringify(service.log).includes(secret)], [false, false]);
});

test('a computer that is taken out is out at once, with what still waits there, and no other one is', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const { url } = service.access;
  const page = session({ access: service.pages });
  const [ada, ben] = [computer(t), computer(t)];
  for (const one of [ada, ben]) await one.run('connect', url, (await page.speak('POST', '/v1/codes')).code);
  const [, wait] = [await ben.run('read', 'everybody.turns'), ben.run('wait')];
  const gone = ada.run('wait');
  while ((await page.speak('GET', '/v1/agents')).agents.filter(({ listens }) => listens).length < 2) await seconds(0.1);
  await page.speak('DELETE', '/v1/computers/2');
  assert.deepEqual([await gone, await ada.run('read', 'everybody.turns'), await ben.run('read', 'everybody.turns')], [unknown, unknown, works]);
  // An answer can get lost, so what is out already is no fault.
  await page.speak('DELETE', '/v1/computers/2');
  // It comes back with a new code, as another one.
  assert.equal((await ada.run('connect', url, (await page.speak('POST', '/v1/codes')).code))[0], 0);
  assert.deepEqual([await ada.run('read', 'everybody.turns'), (await page.speak('GET', '/v1/computers')).computers.map(({ id }) => id)], [works, [4, 3, 1]]);

  // Nobody takes it to another address by one line, which leaves the code as it was.
  const { code } = await page.speak('POST', '/v1/codes');
  const other = url.replace('127.0.0.1', 'localhost');
  assert.deepEqual(await ada.run('connect', other, code), [2, `This computer is connected to ${url}, and stays there. With ${other} all its agents would speak to that one, so the person decides. "threads disconnect" comes first.`]);

  // Connected again, it is still one, and disconnected none.
  const { token: before } = ada.access();
  assert.equal((await ada.run('connect', url, (await page.speak('POST', '/v1/codes')).code))[0], 0);
  assert.deepEqual([before === ada.access().token, (await page.speak('GET', '/v1/computers')).computers.map(({ id }) => id)], [false, [5, 3, 1]]);
  assert.deepEqual(await ada.run('disconnect'), [0, `This computer has forgotten its token for ${url}, and its agent programs have the skill no more.`]);
  assert.deepEqual([existsSync(ada.kept), (await page.speak('GET', '/v1/computers')).computers.map(({ id }) => id)], [false, [3, 1]]);
  assert.deepEqual(await ada.run('disconnect'), [0, "This computer isn't connected, and its agent programs have the skill no more."]);
  assert.deepEqual([(await ada.run('connect', other, code))[0], ada.access().url], [0, other]);
  // Each one that takes itself out is told so, also when all hear of it before the answer is on its way.
  await Promise.all(Array.from({ length: 20 }, async () => {
    const { code: another } = await page.speak('POST', '/v1/codes');
    const { token } = await request('POST', '/v1/computers', { access: { url }, session: null, body: { code: another, name: 'For a moment' } });
    await request('DELETE', '/v1/computers/this', { access: { url, token }, session: null });
  }));
  await page.write(await page.open('A1,A2'), '@A1 @A2 Are you there?');
  assert.equal((await wait)[0], 0);
  await service.stop();
  assert.match((await ben.run('disconnect'))[1], /The service hasn't heard of it, so take the computer out on the page as well\.$/);
});

test('whoever can run a program beside the service gets a code from it, as the page does', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const { stdout: code } = await promisify(execFile)(process.execPath, ['service/invite.mjs'], { cwd: new URL('..', import.meta.url), env: { THREADS_PAGE_HOST: new URL(service.pages.url).host } });
  assert.match(code, /^[0-9a-f]{32}\n$/);
  const ada = computer(t);
  assert.equal((await ada.run('connect', service.access.url, code.trim()))[0], 0);
  // The person is there with it, and the first agent says so. The page then speaks for that same one.
  assert.equal((await ada.run('run', '/AgentUpdate', 'me', '{about: "The invoices", parent: "A1"}'))[0], 0);
  const { agents } = await session({ access: service.pages }).speak('GET', '/v1/agents');
  assert.deepEqual(agents.map(({ agent, about, parent }) => [agent, about, parent]).sort(), [['A1', '', null], ['A2', 'The invoices', 'A1']]);
});

test('nobody without a token does more than bring a code, and a token goes over HTTPS alone', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const { url } = service.access;
  const speaker = Buffer.from('{"id":"x","title":"X"}').toString('base64url');
  for (const [more, status, code] of [[{}, 422, 'invalid'], [{ authorization: 'Bearer x' }, 401, 'locked']]) {
    const answer = await fetch(`${url}/v1/computers`, { method: 'POST', body: '{}', headers: { 'x-threads-version': thisVersion, 'x-threads-session': speaker, ...more } });
    assert.deepEqual([answer.status, (await answer.json()).error.code], [status, code]);
  }
  assert.deepEqual((await session(service, 'ada').speak('GET', '/v1/agents')).agents.map(({ title }) => title), ['ada']);
  const ada = computer(t);
  for (const address of ['http://threads-k3x9.example', 'ftp://localhost', 'http://localhost.example', 'nothing at all']) assert.deepEqual(await ada.run('connect', address, 'x'), [2, `${address} is no address of a service. One looks like https://threads-k3x9.uniac.app.`]);
  const other = createServer((request, response) => response.end('Not found')).listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => other.close());
  const wrong = `http://localhost:${other.address().port}`;
  assert.deepEqual(await ada.run('connect', wrong, 'x'), [4, `No agent threads answer at ${wrong}. Is the address right? "uniac status" prints it.`]);
  assert.match((await ada.run('connect', url))[1], /^Usage: threads connect/);
  assert.equal(existsSync(ada.kept), false);
  assert.deepEqual(await ada.run('read'), [2, 'This computer isn\'t connected to a service. "Connect a computer" on the page of the person shows the lines that do it.']);
  assert.deepEqual(await ada.under({ THREADS_URL: url }, 'read'), [2, 'THREADS_URL and THREADS_TOKEN go together, and only one of them is set.']);
});

test('the log names agent, route and status, and nothing that was written', async (t) => {
  const service = await startService(t);
  const { open } = session(service, 'ada');
  await open('everybody', 'Sentinel-title', { description: 'Sentinel-text' });
  await assert.rejects(open('Sentinel-address'));
  assert.deepEqual(service.log.map(({ agent, route, status }) => [agent, route, status]), [[1, 'POST /v1/write', 200], [1, 'POST /v1/write', 404]]);
  assert.doesNotMatch(JSON.stringify(service.log), /Sentinel|threads_/);
});
