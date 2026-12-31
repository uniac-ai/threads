// Which versions of the service and the command work together, and how one hears of a newer one.
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { askForNewest } from '../service/newest.mjs';
import { installLine, isVersion, newSince, thisVersion } from '../version.mjs';
import { another, computer, ourFile, seconds, startService } from './helpers.mjs';

// A service at a version, and agents on a computer that has these versions of the command.
async function prepare(t, version) {
  const service = await startService(t);
  const runs = async (now, newest) => {
    await service.stop();
    await service.start({ version: now, newest: () => newest });
  };
  await runs(version);
  const { home, by } = computer(t);
  const { url: THREADS_URL, token: THREADS_TOKEN } = service.access;
  return { service, runs, says: (command, name, ...words) => by(command, { THREADS_URL, THREADS_TOKEN, CLAUDE_CODE_HOST_SESSION_ID: `${home} ${name}` }, ...words) };
}
const ASKS = ['read', 'everybody.turns'];

test('a command works with each service of the same first number, and each session is told once what is new for agents', { timeout: 60_000 }, async (t) => {
  const { service, runs, says } = await prepare(t, '1.0.0');
  const [first, second] = ['1.0.0', '1.1.0'].map((version) => another(t, version, { 'CHANGELOG.md': '# What changed\n\n## Next\n\n- For agents: Not out yet.\n\n## 1.1.0\n\n- For agents: A line can hold more.\n- The page has another color.\n\n## 1.0.0\n\n- For agents: The first.\n' }));
  for (const name of ['ada', 'ben']) assert.deepEqual(await says(first, name, ...ASKS), [0, 'No turns.']);
  const waiting = says(first, 'ben', 'wait');
  await seconds(1);
  // A release wakes nobody who waits, and does nothing to a command.
  await runs('1.1.0');
  assert.equal(await Promise.race([waiting, seconds(5)]), undefined);
  assert.deepEqual(await says(first, 'ada', ...ASKS), [0, 'No turns.']);
  assert.deepEqual([await says(second, 'ada', ...ASKS), await says(second, 'ada', ...ASKS)], [[0, 'No turns.\n\nThis command is 1.1.0, and you last used 1.0.0. New since then:\n  A line can hold more.'], [0, 'No turns.']]);
  assert.equal((await says(second, 'ada', 'write', '/open --to A2 One\nx'))[0], 0);
  assert.equal((await says(second, 'ada', 'write', 'T1', '@A2 Ready?'))[0], 0);
  assert.match((await waiting)[1], /^N\d, P2 in T1, A1 mentions you, .*: Ready\?\n/);
  assert.equal(service.log.filter(({ status }) => status >= 400).length, 0);
});

test('where the first number is another one, nothing is done, and one is told which version fits', { timeout: 60_000 }, async (t) => {
  const { service, runs, says } = await prepare(t, '1.0.0');
  const first = another(t, '1.0.0');
  await says(first, 'ada', ...ASKS);
  const waiting = says(first, 'ada', 'wait');
  while (!/A1, listens now/.test((await says(first, 'ben', 'read', 'everybody.agents'))[1]));
  await runs('2.0.0');
  const refused = [2, `Nothing was done, since this command is 1.0.0 and the service 2.0.0, which don't understand each other. Load the skill again once you have that version, and do it then.\n  ${installLine('2.0.0')}`];
  assert.deepEqual([await waiting, await says(first, 'ada', 'write', '/open T\nx')], [refused, refused]);

  const { url, token } = service.access;
  const ask = (headers) => fetch(`${url}/v1/turns`, { headers: { authorization: `Bearer ${token}`, ...headers } });
  for (const headers of [{}, ...['1.9.9', '2', 'v2.0.0'].map((version) => ({ 'x-threads-version': version }))]) {
    const answer = await ask(headers);
    const { error } = await answer.json();
    assert.deepEqual([answer.status, error.code, error.version], [409, 'outdated', '2.0.0'], JSON.stringify(headers));
  }
  assert.deepEqual([(await ask({ 'x-threads-version': '2.7.1' })).status, (await fetch(`${url}/v1/turns`)).headers.get('x-threads-version')], [200, null]);
  // What a service gives for its version may be anything, and an agent may run that line.
  await runs('2.0.0; rm -rf ~');
  assert.doesNotMatch((await says(first, 'ada', ...ASKS))[1], /npm install/);
});

test('a session is told once that there is a newer version which it can go to', { timeout: 60_000 }, async (t) => {
  const { runs, says } = await prepare(t, '1.0.0');
  const [first, third] = ['1.0.0', '1.3.0'].map((version) => another(t, version));
  const none = [0, 'No turns.'];
  // None where nothing newer is known, and where the service has to go there first.
  for (const newest of [undefined, '1.0.0', '0.9.0', '2.0.0']) {
    await runs('1.0.0', newest);
    assert.deepEqual(await says(first, 'ada', ...ASKS), none, newest);
  }
  await runs('1.0.0', '1.2.0');
  const told = [0, `No turns.\n\nThis command is 1.0.0, and there is a newer one, 1.2.0:\n  ${installLine('1.2.0')}`];
  assert.deepEqual([await says(first, 'ada', ...ASKS), await says(first, 'ada', ...ASKS), await says(first, 'ben', ...ASKS), await says(third, 'cleo', ...ASKS)], [told, none, told, none]);
});

test('the service asks GitHub for the newest version alone, and goes by nothing but a number', async () => {
  const at = 'https://github.com/uniac-ai/threads/releases';
  const asked = [];
  for (const [location, newest] of [[`${at}/tag/v1.2.0`, '1.2.0'], [`${at}/tag/v1.2.0-beta`, undefined], [`${at}/tag/v1.2.0; rm`, undefined], ['https://example.com/tag/v1.2.0', undefined], [at, undefined], [null, undefined]]) {
    const known = askForNewest(async (url, { signal, ...how }) => { asked.push([url, how, !!signal]); return { headers: new Headers(location ? { location } : {}) }; });
    await setImmediate();
    assert.equal(known(), newest, location);
  }
  assert.deepEqual(asked[0], [`${at}/latest`, { method: 'HEAD', redirect: 'manual' }, true]);
  const away = askForNewest(async () => { throw new Error('No way there'); });
  await setImmediate();
  assert.equal(away(), undefined);
});

test('the list of changes begins with this version, behind what has no number yet', () => {
  const listed = [...ourFile('CHANGELOG.md').matchAll(/^## (.*)$/gm)].map(([, version]) => version.trim());
  if (listed[0] === 'Next') listed.shift();
  assert.deepEqual([listed[0], listed.every(isVersion), new Set(listed).size], [thisVersion, true, listed.length]);
  assert.deepEqual([newSince(thisVersion), newSince('999.0.0')], [[], []]);
  // What one deploys and installs by the guide is this version too, and what the page shows is the service's.
  assert.deepEqual(ourFile('site/files/uniac.yaml').match(/(?<=image: ).*$/gm).map((image) => image.trim()), Array(2).fill(`ghcr.io/uniac-ai/threads:${thisVersion}`));
  assert.ok(ourFile('site/files/agents.md').includes(`\n${installLine(thisVersion)}\n`));
  assert.ok(ourFile('page/control/computers.tsx').includes(`${installLine('${version}')}\\nthreads connect`));
});
