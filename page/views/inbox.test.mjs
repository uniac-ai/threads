import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { InboxView } from './inbox';
  export const render = (props) => renderToStaticMarkup(<InboxView {...props} />);`);
const [me, ada, ben] = [['A9', 'robin'], ['A1', 'ada'], ['A2', 'ben']].map(([agent, name]) => ({ agent, name, title: name }));
const thread = { id: 'T1', title: 'The release' };
const note = (number, place, more) => ({ number, place, thread, who: [ada], at: 0, new: 0, ...more });
const parts = {
  waits: [note('N1', 'P2', { did: 'mentions you', text: 'May it go out?' }), note('N2', 'P3', { did: 'mentions you', text: 'And this?' })],
  told: [note('N3', 'P4', { did: 'acked', text: 'It is done.' })], updates: [],
  asked: [{ id: 'P7', thread, at: 0, text: 'Who has read it?', waits: [{ who: ada, ended_at: 1 }, { who: ben, ended_at: null }] }],
};
const counts = Object.fromEntries(Object.entries(parts).map(([part, { length }]) => [part, length]));
const shows = (tab, opened = null, more = {}) => load().render({ tab, counts, notes: tab === 'asked' ? [] : parts[tab], awaited: parts.asked, me, opened, kinds: {}, kind: null, computers: [], onEnd() {}, ...more });

test('each part of the inbox shows its own lines, and how one ends them', () => {
  const ends = (html) => [...html.matchAll(/class="number note__number">(N\d)<|<x-button aria-label="(Ack|Clear)"|class="link">(Clear all)</g)].map(([, number, press, all]) => number ?? press ?? all);
  assert.deepEqual([ends(shows('waits')), ends(shows('told')), ends(shows('updates'))], [['N1', 'Ack', 'N2', 'Ack'], ['Clear all', 'N3', 'Clear'], []]);
  assert.match(shows('updates'), /class="inbox__none quiet">Nothing is new where you are a member\.</);
  // What the person wrote waits for whom it still does.
  const asked = shows('asked');
  assert.deepEqual([asked.includes('Who has read it?'), /waits for[^]*A2/.test(asked), asked.includes('A1')], [true, true, false]);
});

test('the heads of all parts say how much stands in each, and which one shows', () => {
  const heads = [...shows('told').matchAll(/<a href="#\/(\w+)"( aria-current="page")?[^>]*><b class="inbox__count( quiet)?">(\d)<\/b>([^<]+)</g)].map(([, part, here, quiet, count, name]) => [part, !!here, !!quiet, count, name]);
  assert.deepEqual(heads, [['waits', false, false, '2', 'Waits for you'], ['told', true, false, '1', 'For you'], ['updates', false, true, '0', 'Updates'], ['asked', false, false, '1', 'You wait for']]);
  assert.match(shows('waits', 'P3'), /<li class="note note--call note--opened">[^]*N2/);
});

test('a line says who did what and where, and below it the subject, or else how the post begins', () => {
  const says = (more) => { const html = load().render({ tab: 'updates', counts, notes: [note('N8', 'P4', more)], awaited: [], me, opened: null, kinds: {}, kind: null, computers: [], onEnd() {} }); return ['did', 'words'].map((row) => html.split(`note__${row}`)[1].split('>').slice(1).join('>').split(row === 'did' ? '<span class="quiet small">' : '</a>')[0].replace(/<[^>]*>/g, '')); };
  assert.deepEqual(says({ did: 'mentions you', heading: 'May it go out?', text: 'All is tested.' }), ['N8ada (A1) mentions you in T1 The release', 'May it go out?']);
  assert.deepEqual(says({ did: 'acked', text: 'It is done.', above: { id: 'P2', called: 'May it?' } }), ['N8ada (A1) acked in T1 › P2 The release', 'It is done.']);
  assert.deepEqual(says({ new: 2 }), ['N82 new by ada (A1) in T1', 'The release']);
  assert.deepEqual(says({ thread: undefined, place: 'W5', did: 'completed W6', new: 1, work: { id: 'W5', title: 'The shop', turn: [{ id: 'W7', title: 'Test it', who: [ada] }], state: 'held' } }), ['N8ada (A1) completed W6 W5', 'The shop Now: Test it']);
  assert.deepEqual(says({ thread: undefined, place: 'W6', did: 'asks', work: { id: 'W6', title: 'Build it', in: { id: 'W5', title: 'The shop' }, turn: [{ id: 'P7', in: 'W6', who: [me] }], state: 'held' } }), ['N8ada (A1) asks W6 in W5 The shop', 'Build it Waits for you at P7']);
});

test('beside the hour a line says how many works an answer sets free, where nothing cuts it off', () => {
  const blocks = ['W6', 'W7'].map((id) => ({ id, title: 'Test it' }));
  const beside = (more) => load().render({ tab: 'updates', counts, notes: [note('N8', 'P4', { did: 'mentions you', text: 'May it?', ...more })], awaited: [], me, opened: null, kinds: {}, kind: null, computers: [], onEnd() {} }).split('<span class="quiet small">')[1].split('<time')[0].replace(/<[^>]*>/g, '');
  assert.deepEqual([beside({ blocks, new: 2 }), beside({ blocks: blocks.slice(1) }), beside({})], ['blocks 2 · 2 new · ', 'blocks 1 · ', '']);
});

test('where there are several kinds of lines, one can look at one of them alone', () => {
  const kinds = (html) => [...html.matchAll(/class="kind" aria-pressed="(\w+)">([^<]+)(?:<b class="number">(\d))?/g)].map(([, on, name, count]) => [on === 'true', name.trim(), count]);
  assert.deepEqual(kinds(shows('waits', null, { kinds: { blocks: 1, works: 0, threads: 2 }, kind: 'blocks' })), [[false, 'All', undefined], [true, 'Blocks a work', '1'], [false, 'Threads', '2']]);
  assert.deepEqual(kinds(shows('waits', null, { kinds: { blocks: 0, works: 0, threads: 2 } })), []);
});
