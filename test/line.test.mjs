// The page writes actions and the service reads them, by the same list of fields.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Actions } from '../service/actions.mjs';
import * as line from '../service/line.mjs';

const list = new Actions().list().filter(({ written }) => written);
const of = (at) => list.filter((action) => (at === 'nothing' ? [at] : ['place', at]).includes(action.at));

test('actions are read as they were written, with the words beside them', () => {
  for (const [at, acts, text] of [
    ['post', [['choices', { '--several': true, choices: ['Tonight', 'Tomorrow at 9:00', 'Not yet'] }], ['ack', {}]], 'When?\n\n--several is no option here'],
    ['post', [['close', {}], ['open', {}]], '  - indented\n    - words'], ['post', [['ack', {}]], ''],
    ['nothing', [['open', { '--to': ['A2'], '--ref': ['env:dev', 'part:web'], title: 'A title, with -- in it', description: '> /close is a text here' }]], ''],
    ['thread', [['describe', { title: 'A title', description: 'Text' }]], ''], ['thread', [['describe', { description: 'Text' }]], ''], ['thread', [['close', { '--all': true, outcome: 'It is settled' }]], ''],
  ]) {
    const written = line.write(acts.map(([name, said]) => ({ action: of(at).find((one) => one.name === name), said })), text);
    const { acts: read, text: rest } = line.read(of(at), written);
    assert.deepEqual([read.map(({ name, said, wrong }) => [name, said, wrong]), rest], [acts.map(([name, said]) => [name, said, undefined]), text], written);
  }
});

test('a post is called by its heading or its first words, without the names in front, and begins with its first paragraph', () => {
  const long = `${'word '.repeat(60)}end`;
  for (const [text, first, begins, heading] of [
    ['It is up.\nMore.', 'It is up.', 'It is up.\nMore.'], ['It is up.\n\nMore.', 'It is up.', 'It is up. …'], ['@A3\n\n@A2, @ada: may it?', 'may it?', 'may it?'], ['@A2 and @A3 Look.', 'Look.', 'Look.'], ['@A2 #812 is in.', '#812 is in.', '#812 is in.'],
    // A sentence that goes on from the name keeps it.
    ['@A2 is right.', '@A2 is right.', '@A2 is right.'], ["@A2's table", "@A2's table", "@A2's table"], ['The table, @A3', 'The table, @A3', 'The table, @A3'], ['@A3 @ada', '@ada', '@ada'], ['@A3', '@A3', '@A3'],
    ['# The table\nIt is slow.\n\nMore.', 'The table', 'It is slow. …', 'The table'], ['@A2\n## The table', 'The table', '', 'The table'], ['# The table\n@A3 May it go?', 'The table', 'May it go?', 'The table'], ['#hash', '#hash', '#hash'],
    [`${'x'.repeat(279)}\u{1f600}`, `${'x'.repeat(279)}\u{1f600}`, `${'x'.repeat(279)} …`], [`At https://uniac.ai/${'x'.repeat(300)}`, `At https://uniac.ai/${'x'.repeat(300)}`, `At https://uniac.ai/${'x'.repeat(260)} …`],
    [long, long, `${'word '.repeat(56).trim()} …`], ['x'.repeat(300), 'x'.repeat(300), `${'x'.repeat(280)} …`],
  ]) assert.deepEqual([line.firstWords(text), line.begins(text)], [first, { ...(heading && { heading }), text: begins }], text);
  assert.deepEqual(['**The logo**', '# The **logo**', 'Is 2**8 enough?'].map(line.called), ['“The logo”', 'The logo', '“Is 2**8 enough?”']);
  assert.deepEqual(['@A2 @A3 # The table\nx', '@A2\n# The table', '@A2 The # sign', '# The table'].map(line.laidOut), ['@A2 @A3\n\n# The table\nx', '@A2\n\n# The table', '@A2 The # sign', '# The table']);
  assert.deepEqual(['# The table\nx', '@A2 Look.\nx', long].map(line.called), ['The table', '“Look.”', `“${'word '.repeat(12).trim()} …”`]);
  // A subject stands there whole, and only one from before it had a limit is cut.
  const subject = 'word '.repeat(16).trim();
  assert.deepEqual([`# ${subject}`, `# ${subject} and more`].map(line.called), [subject, `${subject} …`]);
});

test('an option stands before the words of a line or behind them, and never becomes a part of them', () => {
  for (const [text, said, wrong] of [
    ['/open Tax --to A4 --ref env:dev\nIn each line.', { '--to': ['A4'], '--ref': ['env:dev'], title: 'Tax', description: 'In each line.' }],
    ['/open --to A1 --ref env:dev Tax in it --to A2, A4 --ref part:web', { '--to': ['A1', 'A2', 'A4'], '--ref': ['env:dev', 'part:web'], title: 'Tax in it' }, '/open lacks its description.'],
    ['/open What --live shows\nx', { title: 'What --live shows', description: 'x' }], ['/open What `--to` does\nx', { title: 'What `--to` does', description: 'x' }], ['/open Tax\nIt goes --to A4', { title: 'Tax', description: 'It goes --to A4' }],
    ['/open Tax --to\nx', {}, '--to needs its value.'], ['/open Tax --to A4 in each line\nx', {}, '/open has words on both sides of its options: in each line'],
  ]) {
    const { acts: [{ said: has, wrong: is }] } = line.read(of('nothing'), text);
    assert.deepEqual([has, is], [said, wrong], text);
  }
});

test('an action stands anywhere at the beginning of a line in one\'s own words, and leaves the rest of the text as it is', () => {
  for (const [text, names, rest] of [
    ['One.\n/ack\nTwo.', ['ack'], 'One.\nTwo.'], ['/open One?\n\n/choices a, b\nTwo.', ['open', 'choices'], 'One?\n\nTwo.'], ['\n\n/ack\n\n', ['ack'], ''],
    [' /ack', [], ' /ack'], ['> /ack', [], '> /ack'], ['> a\n/ack', [], '> a\n/ack'], ['> a\n\n/ack', ['ack'], '> a'], ['```\n/ack\n```', [], '```\n/ack\n```'], ['\\/ack', [], '\\/ack'], ['a\n    /ack', [], 'a\n    /ack'], ['/etc/hosts', [], '/etc/hosts'], ['/ack`', [], '/ack`'], ['/ack`now`', [], '/ack`now`'], ['/ack `now`', ['ack'], '`now`'],
  ]) {
    const { acts, text: said } = line.read(of('post'), text);
    assert.deepEqual([acts.map(({ name }) => name), said], [names, rest], text);
  }
});
