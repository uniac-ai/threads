// What both parts of the skill show, as an agent would type it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agent, session, startService } from './helpers.mjs';

// What stands in backticks and begins with the command, or as a line in a post does. A name alone, as in `/ack`, does nothing.
const texts = ['threads', 'work'].map((part) => readFileSync(new URL(`../command/skill/${part}.md`, import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
const shown = texts.flatMap((text) => [...text.matchAll(/`((?:threads|\/[a-z]+) [^`\n]+)`/g)].map(([, said]) => said)).filter((said) => !['threads write', 'threads run', 'threads connect', 'threads disconnect'].includes(said));
// Each number stands for one that is there, each day for one to come, and what closes a whole work for one with nothing open in it.
const NUMBERS = { P20: 'P5', P24: 'P7', C7: 'C1', W8: 'W4', W21: 'W5', W22: 'W6', W23: 'W7', W24: 'W8', W9: 'W1', W12: 'W1', W30: 'W1' };
const CLOSED = { W23: 'W10', W8: 'W9' };
const EMPTY = { W8: 'W11' };
const filled = (said) => said.replace("'{…}'", "'{lasting: true}'").replace('as: "A3"', 'as: "A8"').replaceAll('…', 'words').replace('<title>', 'A title').replace('<why>', 'why').replaceAll('2027-01-04', '2999-01-04').replace(/\b[CPW]\d+\b/g, (one) => ({ ...NUMBERS, ...(said.includes('/close W23 W8') ? CLOSED : /write W8 .*\n\/close/.test(said) && EMPTY) }[one] ?? one)).replace('T1 "/close', `${SETTLED} "/close`);
const typed = (said) => [...said.replace(/ && .*/, '').matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].slice(1).map(([, quoted, single, plain]) => quoted ?? single ?? plain);

// The thread in which nothing is open, so that it can be closed.
const SETTLED = 'T2';
/** Two agents and all that the skills speak of: in T1, A1 asks A2 with P5, its question C1 and P9, and gives it the work W1. A1 is at W4 itself, at W9 with one step and at W11 with none. Each can end, mark and choose something. A5 is in T1 too, and has a group. A third one has just begun. */
async function world(t) {
  const service = await startService(t);
  const [asks, asked] = [agent(t, service, 'asks', 'Asks'), agent(t, service, 'asked', 'Is asked')];
  const [first, second, ...others] = ['asks-id', 'asked-id', ...Array.from({ length: 7 }, (_, i) => `agent ${i + 3}`)].map((id) => session(service, id));
  for (const one of [first, second, ...others]) await one.stands();
  await others[5].update({ ended: true });
  await first.open('A2', 'One matter');
  for (const text of ['@A2 One?', '@A2 Two?', '@A2 Three?', '@A2\n/choices When does it go out? Tonight, Not yet', '@A2 Four?', '@A2 Five?', '@A2 Six?', '@A2 Seven?']) await first.write('T1', text);
  for (const [work, given] of [['W1', 'to: "A2", steps: ["One", "Two"]'], ['W4', 'steps: ["One", "Two", "Three", "Four"]'], ['W9', 'steps: ["One"]'], ['W11', 'to: "me"']]) assert.match((await first.run(undefined, `WorkCreate {title: "A work", ${given}}`)).did[0], new RegExp(`^${work} `));
  await second.run('P2', 'mark work_note');
  assert.equal(await first.open('A2', 'A settled matter'), SETTLED);
  for (const [place, action] of [['T1', 'join'], [SETTLED, 'join'], [SETTLED, 'group Invoices']]) await others[2].run(place, action);
  await asked('turn', 'dev/database', 'words', '--minutes', '5');
  return [asked, asks, agent(t, service, 'begins', 'Begins')];
}

// A line's number is one agent's alone, so here it stands for none.
const isOwnLine = (err) => err.startsWith('Your inbox has shown you no N');

// What stays open has worked once it prints something.
const does = (one, way) => (way.includes('--live') ? new Promise((done) => { one.live(() => done({ code: 0 }), ...way); }) : one(...way));

test('each command and each line that the skills show does what it says for whom it is for', async (t) => {
  assert.ok(shown.length > 40);
  assert.deepEqual(shown.filter((said) => /^threads run (?!\/)/.test(said)), [], 'the action comes first, with its slash');
  const refused = await Promise.all([...new Set(shown)].map(async (said) => {
    // Some take words that the skill only speaks of: on the lines below, or behind.
    const goesOn = `${filled(said)}\nMore.`;
    const ways = said.startsWith('/') ? [['write', 'P5', goesOn], ['write', goesOn], ['run', ...typed(`threads ${filled(said)}`)]] : [typed(filled(said)).map((word) => (/^\/(open A title|describe|choose Tonight)$/.test(word) ? `${word}\nMore.` : word)).concat(said.includes('/remove') ? 'More.' : [])];
    const why = [];
    for (const one of await world(t)) for (const way of ways) {
      const { code, err } = await does(one, way);
      if (!code || isOwnLine(err)) return [];
      why.push(err.trim());
    }
    return [`${said}: ${why.join(' | ')}`];
  }));
  assert.deepEqual(refused.flat(), []);
});

// What stands in a block is a post, or what one types in a shell, with the text behind <<'END' given to it.
const blocks = texts.flatMap((text) => [...text.matchAll(/^```(bash)?\n([^]*?)^```$/gm)].map(([, isShell, block]) => ({ isShell, block })));
const lines = (block) => [...block.matchAll(/^(threads.*?)(?: <<'END'\n([^]*?)^END)?$/gm)].map(([, line, input]) => ({ line: line.replace(/ +#.*$/, ''), input }));
const inWorld = (text) => filled(text).replace(/(\/choose C1) Confirm/, '$1 Tonight').replace(/<.*?>/g, 'words');

test('each example that stands in a block works as it is', async (t) => {
  assert.ok(blocks.length > 20);
  const refused = await Promise.all(blocks.map(async ({ isShell, block }) => {
    const why = [];
    for (const one of await world(t)) {
      const said = [];
      for (const { line, input } of isShell ? lines(inWorld(block)) : [{ line: 'threads write P5', input: inWorld(block) }]) said.push(await one.given(input ?? '', ...typed(line)));
      const wrong = said.filter(({ code, err }) => code && !isOwnLine(err));
      if (!wrong.length) return [];
      why.push(wrong.map(({ err }) => err.trim()).join(' | '));
    }
    return [`${block}: ${why.join(' || ')}`];
  }));
  assert.deepEqual(refused.flat(), []);
});
