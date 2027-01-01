// The person's page shows actions before they are sent, and sends the lines that an agent would type.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitting, idle, isWhole, reactions, request, understood, written } from '../page/control/actions.ts';
import { Actions } from '../service/actions.mjs';
import { REACTIONS } from '../service/posts.mjs';

const actions = new Actions().list();
const at = (place) => fitting(actions, place);

test('the lines and what is shown of them are the same', () => {
  for (const [place, lines, draft] of [
    ['post', '/fyi\nMay it go?\n\n- one', { acts: [{ action: 'fyi', fields: {} }], text: 'May it go?\n\n- one' }],
    ['post', '/ack\nyes', { acts: [{ action: 'ack', fields: {} }], text: 'yes' }],
    ['thread', '/close --all\nSettled\n\n- one', { acts: [{ action: 'close', fields: { '--all': 'yes' } }], text: 'Settled\n\n- one' }],
    ['thread', '/describe A title\nTwo\nlines', { acts: [{ action: 'describe', fields: { title: 'A title' } }], text: 'Two\nlines' }],
    ['thread', '/fyi\n/choices --several Tonight,Tomorrow at 9:00\nWhen?', { acts: [{ action: 'fyi', fields: {} }, { action: 'choices', fields: { '--several': 'yes', choices: 'Tonight, Tomorrow at 9:00' } }], text: 'When?' }],
    ['post', '/choices When does it go out? Tonight,Not yet\nTell me.', { acts: [{ action: 'choices', fields: { question: 'When does it go out?', choices: 'Tonight, Not yet' } }], text: 'Tell me.' }],
    ['post', '/choose C5 Net,Tax\nBoth.', { acts: [{ action: 'choose', fields: { question: 'C5', choice: 'Net, Tax' } }], text: 'Both.' }],
    ['work', '/close\nIt is there.', { acts: [{ action: 'close', fields: {} }], text: 'It is there.' }],
    ['work', '/close --off\nNobody needs it.', { acts: [{ action: 'close', fields: { '--off': 'yes' } }], text: 'Nobody needs it.' }],
    // A step can hold a comma, can have braces of its own, and can go beside another one.
    ['thread', '/WorkCreate {title: "A", steps: ["One, two",{"title":"Three, four","to":"A5","blockedBy":["W30"]},["Five","Six"]], blockedBy: ["C7","2027-01-04 09:00"]}', { acts: [{ action: 'WorkCreate', fields: { title: 'A', steps: 'One,\u00a0two, {"title":"Three,\u00a0four","to":"A5","blockedBy":["W30"]}, ["Five","Six"]', blockedBy: 'C7, 2027-01-04 09:00' } }], text: '' }],
    ['work', '/WorkCreate {steps: ["x","y"], replaces: ["W22","W23"]}', { acts: [{ action: 'WorkCreate', fields: { steps: 'x, y', replaces: 'W22, W23' } }], text: '' }],
    ['post', '/add A2,form-builder', { acts: [{ action: 'add', fields: { agents: 'A2, form-builder' } }], text: '' }],
    ['nothing', '/open --to A2 --ref env:dev --ref part:web A title\nText', { acts: [{ action: 'open', fields: { '--to': 'A2', '--ref': 'env:dev, part:web', title: 'A title' } }], text: 'Text' }],
  ]) {
    assert.deepEqual(understood(at(place), lines), draft, lines);
    assert.equal(written(actions, place, draft), lines);
  }
  // A question ends with its mark, also where one typed none.
  assert.equal(written(actions, 'post', { acts: [{ action: 'choices', fields: { question: 'When', choices: 'Tonight, Not yet' } }], text: 'x' }), '/choices When? Tonight,Not yet\nx');
  // What can't be done there any more is written all the same.
  assert.equal(written(actions, 'post', { acts: [{ action: 'describe', fields: {} }], text: 'Two.' }), '/describe\nTwo.');
});

test('what has no words and makes no post is run, and all else is written', () => {
  for (const [place, action, fields, text, sent] of [
    ['post', 'ack', {}, '', ['run', { at: 'P1', action: 'ack' }]], ['post', 'ack', {}, 'Yes.', ['write', { at: 'P1', text: '/ack\nYes.' }]], ['post', 'close', {}, ' ', ['run', { at: 'P1', action: 'close' }]],
    ['thread', 'close', {}, 'Over', ['write', { at: 'P1', text: '/close\nOver' }]], ['post', 'react', { reaction: 'looking' }, '', ['run', { at: 'P1', action: 'react looking' }]], ['thread', 'mark', { '--off': 'yes', name: 'x' }, '', ['run', { at: 'P1', action: 'mark --off x' }]],
    ['work', 'close', {}, '', ['run', { at: 'P1', action: 'close' }]], ['work', 'close', { '--off': 'yes' }, 'It is over.', ['write', { at: 'P1', text: '/close --off\nIt is over.' }]],
  ]) assert.deepEqual(request(actions, place, 'P1', { acts: [{ action, fields }], text }), ['POST', ...sent]);
  assert.deepEqual(request(actions, 'post', 'P1', { acts: [], text: 'Yes.' }), ['POST', 'write', { at: 'P1', text: 'Yes.' }]);
});

test('no word is lost, and what is text there stays text', () => {
  for (const [typed, acts, text] of [
    ['Yes.\n/close', ['close'], 'Yes.'], ['/choices --until a, b Which?', ['choices'], '--until a, b Which?'], ['/ack yes', ['ack'], 'yes'], ['/take', [], '/take'], ['/ask A2 Yes?', [], '/ask A2 Yes?'],
    ['/nothing here', [], '/nothing here'], ['Yes.\n/join', [], 'Yes.\n/join'], ['no /ack', [], 'no /ack'], ['/home/me', [], '/home/me'], ['> /close', [], '> /close'], ['```\n/close\n```', [], '```\n/close\n```'],
  ]) {
    const draft = understood(at('post'), typed);
    assert.deepEqual([draft.acts.map(({ action }) => action), draft.text], [acts, text], typed);
  }
});

test('what acts is seen at the head also where it came with characters that nobody sees', () => {
  assert.deepEqual(understood(at('post'), 'Fine.\n/cho\u200bose C7 Yes'), { acts: [{ action: 'choose', fields: { question: 'C7', choice: 'Yes' } }], text: 'Fine.' });
});

test('what does nothing at a place is told apart', () => {
  const none = { member: false, subscribed: [] };
  for (const [stands, post, found] of [
    [none, undefined, ['leave', 'unsubscribe', 'ack']], [{ member: true, subscribed: ['posts'] }, undefined, ['join', 'ack']], [{ member: false, subscribed: ['all'] }, undefined, ['leave', 'subscribe', 'ack']],
    [none, { closes: true, waits: true }, ['leave', 'unsubscribe']], [none, { closes: false, waits: false }, ['leave', 'unsubscribe', 'close', 'ack']],
  ]) assert.deepEqual(idle(stands, post), found);
});

test('an action is offered where it can be written, and all is sent once it is whole', () => {
  const names = (place) => at(place).map(({ name }) => name);
  assert.deepEqual(['thread', 'post', 'work', 'nothing', 'agent'].map((place) => ['close', 'describe', 'ack', 'join', 'open', 'remove'].filter((name) => names(place).includes(name))), [['close', 'describe', 'ack', 'join', 'remove'], ['close', 'ack', 'join', 'remove'], ['close', 'ack', 'join', 'remove'], ['open'], ['remove']]);
  for (const place of ['thread', 'post', 'work', 'nothing', 'agent']) assert.equal(new Set(names(place)).size, names(place).length, place);
  const whole = (place, text, ...acts) => isWhole(actions, place, { acts: acts.map(([action, fields = {}]) => ({ action, fields })), text });
  for (const [is, ...draft] of [
    [false, 'post', ' '], [false, 'post', '', ['fyi']], [false, 'post', '', ['mark']], [false, 'post', '', ['ack'], ['fyi']], [false, 'post', 'Yes.', ['of_another_release']], [false, 'thread', '', ['close']], [false, 'nothing', 'x', ['open']],
    [false, 'post', 'Which?', ['choices', { choices: 'One, ' }]], [false, 'post', '', ['choices', { choices: 'One, Two' }]], [true, 'post', 'Which?', ['choices', { choices: 'One, Two' }]],
    [true, 'post', 'Yes.'], [true, 'post', 'Yes.', ['fyi']], [true, 'post', '', ['ack']], [true, 'post', '', ['close']], [true, 'post', 'Yes.', ['ack'], ['choices', { choices: 'One, Two' }]], [true, 'post', '', ['mark', { name: 'x' }]], [true, 'thread', 'O', ['close']], [true, 'nothing', 'x', ['open', { title: 'T' }]],
  ]) assert.equal(whole(...draft), is, JSON.stringify(draft));
});

test('the page offers every word that one can react with', () => {
  assert.deepEqual(reactions(actions), REACTIONS);
});
