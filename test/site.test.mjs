// The site at threads.uniac.ai: what it serves, and that all of it says the same prompt.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { commands } from '../command/threads.mjs';

const ourFile = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PROMPT = 'Set up Uniac Threads on this machine — read https://threads.uniac.ai/agents.md';

test('the site serves its files and nothing else', async (t) => {
  const site = spawn(process.execPath, ['site/server.mjs'], { cwd: new URL('..', import.meta.url), env: { PORT: '0' } });
  t.after(() => site.kill());
  const [line] = await once(site.stdout, 'data');
  const url = `http://localhost:${JSON.parse(line).listening}`;
  const page = await (await fetch(url)).text();
  // Each file that the page and its style name is there.
  const named = [...`${page}${ourFile('site/files/site.css')}`.matchAll(/(?:src|href)="(\/[^"#]*)"|url\("([^"]+)"\)/g)].map(([, one, other]) => one ?? other);
  assert.ok(named.length > 10);
  for (const path of new Set([...named, '/uniac.yaml'])) assert.equal((await fetch(url + path)).status, 200, path);
  const guide = await fetch(`${url}/agents.md`);
  assert.deepEqual([guide.headers.get('content-type'), await guide.text()], ['text/markdown; charset=utf-8', ourFile('site/files/agents.md')]);
  assert.equal((await fetch(`${url}/agents.md`, { headers: { 'if-none-match': guide.headers.get('etag') } })).status, 304);
  for (const path of ['/server.mjs', '/%2e%2e/server.mjs', '/files/index.html', '/nothing']) assert.equal((await fetch(url + path)).status, 404, path);
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
});

test('the prompt is the same wherever it stands', () => {
  const page = ourFile('site/files/index.html');
  assert.equal(page.split(PROMPT).length, 3);
  for (const [, words] of page.matchAll(/(?:claude:\/\/code\/new\?q|codex:\/\/new\?prompt)=([^"]+)"/g)) assert.equal(decodeURIComponent(words), PROMPT);
  assert.ok(ourFile('site/files/site.js').includes(`'${PROMPT}'`));
  assert.ok(ourFile('README.md').includes(`\n${PROMPT}\n`));
});

test('what agents.md lets an agent run is there', () => {
  const guide = ourFile('site/files/agents.md');
  const used = [...guide.matchAll(/^threads (\w+)|`threads (\w+)/gm)].map(([, one, other]) => one ?? other);
  assert.ok(used.includes('connect'));
  for (const name of used) assert.ok(name in commands, name);
  for (const [, path] of guide.matchAll(/-- node (\S+\.mjs)/g)) assert.ok(ourFile(path));
});
