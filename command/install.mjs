// The skill of this computer: one file made of the parts that were picked here, or of all, in a folder
// that each agent program links to. In front of the parts stands what holds whatever was picked, since
// some apps keep only the beginning of a skill once they have summarized a session.
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { home, textOf } from './access.mjs';

const SKILL = 'agent-threads';
// The last one, what the commands do, is always there.
export const PARTS = ['work', 'threads'];
const folder = join(home, 'skill');
const file = join(folder, 'SKILL.md');
const picks = join(home, 'parts');
const part = (name) => readFileSync(new URL(`skill/${name}.md`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

const links = () => [['Claude Code', process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')], ['Codex', process.env.CODEX_HOME ?? join(homedir(), '.codex')]]
  .filter(([, one]) => existsSync(one)).map(([program, one]) => {
    const link = join(one, 'skills', SKILL);
    const stands = lstatSync(link, { throwIfNoEntry: false });
    return { program, link, stands, isOurs: !!stands?.isSymbolicLink() && (!existsSync(link) || realpathSync(link) === realpathSync(folder)) };
  });

export const isInstalled = () => existsSync(folder);

// Makes the file where it isn't as this version has it. It gets its name once it is whole, since a session may
// read it at any moment. Where several commands do that at the same time, Windows refuses all but one, and
// those look again.
export async function makeSkill() {
  const picked = textOf(picks)?.split(' ') ?? PARTS;
  const texts = PARTS.filter((name) => picked.includes(name)).map((name) => {
    const [, when, text] = /^---\ndescription: (.*)\n---\n([^]*)$/.exec(part(name));
    return { when, text };
  });
  const made = `---\nname: ${SKILL}\ndescription: ${texts.map(({ when }) => when).join(' ')}\n---\n${part('first')}${texts.map(({ text }) => text).join('')}`;
  for (let tries = 9; ; tries--) {
    const whole = `${file}.${randomUUID()}`;
    try {
      if (textOf(file) === made) return;
      writeFileSync(whole, made);
      renameSync(whole, file);
      return;
    } catch (error) {
      if (!tries) throw error;
      await sleep(20);
    } finally {
      rmSync(whole, { force: true });
    }
  }
}

// Links the skill for each agent program that is here. What was picked holds for each version to come.
export async function installSkill(named) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (named.length) writeFileSync(picks, PARTS.filter((name) => named.includes(name) || name === PARTS.at(-1)).join(' '));
  else rmSync(picks, { force: true });
  await makeSkill();
  const all = links();
  for (const { link, stands, isOurs } of all) {
    if (stands && !isOurs) continue;
    mkdirSync(join(link, '..'), { recursive: true });
    if (stands) unlinkSync(link);
    symlinkSync(folder, link, 'junction');
  }
  const [linked, others] = [false, true].map((isOther) => all.filter(({ stands, isOurs }) => (!!stands && !isOurs) === isOther));
  return [
    linked.length ? `${linked.map(({ program }) => program).join(' and ')} ${linked.length > 1 ? 'have' : 'has'} the skill ${SKILL}. A session that begins now knows it.` : `The skill ${SKILL} lies in ${folder}. Nothing links to it yet: this user has no Claude Code or Codex${all.length ? ' without another skill of that name' : ''}.`,
    ...others.map(({ link }) => `${link} is another one's, so it stays.`),
  ].join('\n');
}

// Takes the skill away, and the folder with it once nothing else is kept there.
export function removeSkill() {
  for (const { link, isOurs } of links()) if (isOurs) unlinkSync(link);
  for (const one of [folder, picks]) rmSync(one, { recursive: true, force: true });
  if (existsSync(home) && !readdirSync(home).length) rmdirSync(home);
}
