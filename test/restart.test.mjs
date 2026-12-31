// What a request meets while the service restarts, as at each deployment.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { agent, refusedWith, seconds, session, startService } from './helpers.mjs';

test('each command outlasts a restart of the service', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const [ada, ben] = [agent(t, service, 'ada', 'Ada'), agent(t, service, 'ben', 'Ben')];
  await ada('read', 'everybody.turns');
  await ben('read', 'everybody.turns');
  await ada('write', '/open Hello\nx');
  const woken = ben('wait');
  await seconds(1);
  await service.stop();
  const told = ada('write', 'T1', '@A2 Am I back?');
  await seconds(1);
  // Meanwhile the platform in front of the service answers, in its own words.
  const words = ['{"message":"no upstream"}', '{"error":"no upstream"}', 'null', 'unknown endpoint'];
  let asked = 0;
  const platform = createServer((_, response) => response.writeHead(502).end(words[asked++ % words.length])).listen(new URL(service.access.url).port, '127.0.0.1');
  await once(platform, 'listening');
  while (asked < words.length) await seconds(0.1);
  const closed = once(platform, 'close');
  platform.close();
  platform.closeAllConnections();
  await closed;
  await service.start();
  assert.match((await told).out, /^P2 is under T1\.\n[^]*P2 waits for A2/);
  assert.match((await woken).out, /^N1, P2 in T1, A1 mentions you, .* UTC: Am I back\?\n/);
  assert.match((await ben('read')).out, /\nUnanswered:\n {2}N1, P2 in T1, .*: Am I back\?\n/);
});

test('a write whose answer is lost is done once and answered, and one that never arrives ends', async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada');
  const { fetch } = globalThis;
  let lost = 2;
  t.mock.method(globalThis, 'fetch', async (...sent) => {
    const answer = await fetch(...sent);
    if (lost > 0) throw new Error(`lost, ${lost -= 1} to go`);
    return answer;
  });
  assert.equal(await ada.open('everybody'), 'T1');
  assert.equal((await ada.speak('GET', '/v1/threads')).threads.length, 1);
  await service.stop();
  await Promise.all([
    assert.rejects(ada.speak('GET', '/v1/threads'), refusedWith(4, /^The service can't be reached\.$/)),
    assert.rejects(ada.open('everybody'), refusedWith(4, /it may have arrived/)),
  ]);
});

test('a write waits while another process reads the file', { timeout: 30_000 }, async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada');
  await ada.stands();
  const reads = `const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1], { readOnly: true });
    const all = db.prepare('SELECT id FROM agents UNION ALL SELECT 2').iterate();
    all.next();
    console.log('It reads.');
    setTimeout(() => { [...all]; db.close(); }, 300);`;
  const reader = spawn(process.execPath, ['-e', reads, service.file], { stdio: ['ignore', 'pipe', 'inherit'] });
  await once(reader.stdout, 'data');
  assert.equal(await ada.open('everybody'), 'T1');
});
