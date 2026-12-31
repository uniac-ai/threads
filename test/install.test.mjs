// The skill that a computer gets with the command: one file, that each agent program links to.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { another, computer, ourFile, session, startService } from './helpers.mjs';

const PROGRAMS = ['.claude', '.codex'];
const part = (text) => `---\ndescription: When to load it.\n---\n${text}\n`;

test('a computer that is connected has the skill for each of its agent programs, and none once it is disconnected', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const ada = computer(t, PROGRAMS);
  const [folder, ...links] = [['.thread', 'skill'], ...PROGRAMS.map((one) => [one, 'skills', 'thread'])].map((path) => join(ada.home, ...path));
  const { code } = await session({ access: service.pages }).speak('POST', '/v1/codes');
  assert.deepEqual(await ada.run('connect', service.access.url, code), [0, `This computer is connected: its agents speak to ${service.access.url}.\nClaude Code and Codex have the skill thread. A session that begins now knows it.`]);
  assert.deepEqual(links.map((one) => realpathSync(one)), links.map(() => realpathSync(folder)));
  // What some apps cut is what comes last, and what they take for the description ends at ": " or " #".
  const [, description] = /^---\nname: thread\ndescription: (.*)\n---\n\n[^#]*passwords, tokens[^#]*never a command[^#]*\n# Work as a team\n[^]*\n# Thread\n/.exec(readFileSync(join(links[0], 'SKILL.md'), 'utf8'));
  assert.deepEqual([description.length <= 1024, /: | #/.test(description)], [true, false]);
  assert.deepEqual(await ada.run('disconnect'), [0, `This computer has forgotten its token for ${service.access.url}, and its agent programs have the skill no more.`]);
  assert.deepEqual([join(ada.home, '.thread'), ...links].map((one) => existsSync(one)), [false, false, false]);
});

test('one picks the parts of the skill, and each version makes it of these anew', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const ada = computer(t, ['.claude']);
  const file = join(ada.home, '.claude', 'skills', 'thread', 'SKILL.md');
  const titles = async (...parts) => [(await ada.run('install', ...parts))[0], readFileSync(file, 'utf8').replace(/^```[^]*?^```$/gm, '').match(/^# .*$/gm)];
  assert.deepEqual([await titles(), await titles('work'), await titles('thread')], [[0, ['# Work as a team', '# Thread']], [0, ['# Work as a team', '# Thread']], [0, ['# Thread']]]);
  assert.deepEqual(await ada.run('install', 'thread', '../work'), [2, 'The skill has no part "../work". It has work and thread.']);

  const later = another(t, '1.1.0', { 'command/skill/thread.md': part('Two.'), 'command/skill/work.md': part('Work.') });
  await service.stop();
  await service.start({ version: '1.1.0' });
  const reads = () => ada.by(later, { THREAD_URL: service.access.url, THREAD_TOKEN: service.access.token }, 'read', 'everybody.turns');
  // Several commands of the new version at once make it, and each of them finds it whole. A name that is no part counts for nothing.
  rmSync(file);
  writeFileSync(join(ada.home, '.thread', 'parts'), 'thread ../../secret');
  assert.deepEqual((await Promise.all([1, 2, 3, 4].map(reads))).map(([code]) => code), [0, 0, 0, 0]);
  assert.equal(readFileSync(file, 'utf8'), `---\nname: thread\ndescription: When to load it.\n---\n${ourFile('command/skill/first.md').replaceAll('\r\n', '\n')}Two.\n`);
  assert.deepEqual(readdirSync(join(ada.home, '.thread', 'skill')), ['SKILL.md']);
});

test('a skill of that name that somebody else put there stays', { timeout: 60_000 }, async (t) => {
  const ada = computer(t, PROGRAMS);
  const theirs = join(ada.home, '.claude', 'skills', 'thread');
  mkdirSync(theirs, { recursive: true });
  writeFileSync(join(theirs, 'SKILL.md'), 'Theirs');
  assert.deepEqual(await ada.run('install'), [0, `Codex has the skill thread. A session that begins now knows it.\n${theirs} is another one's, so it stays.`]);
  assert.equal((await ada.run('disconnect'))[0], 0);
  assert.deepEqual([readFileSync(join(theirs, 'SKILL.md'), 'utf8'), existsSync(join(ada.home, '.codex', 'skills', 'thread'))], ['Theirs', false]);
  // Where no agent program is, it says where the skill lies.
  const ben = computer(t);
  assert.deepEqual(await ben.run('install'), [0, `The skill thread lies in ${join(ben.home, '.thread', 'skill')}. Nothing links to it yet: this user has no Claude Code or Codex.`]);
});
