import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { ItemsView } from './items';
  export const render = (props) => renderToStaticMarkup(<ItemsView {...props} />);`);
const [me, ada] = [['A9', 'robin'], ['A1', 'ada']].map(([agent, name]) => ({ agent, name, title: name }));
const one = (id, more) => ({ id, title: `About ${id}`, moved_at: 0, new: 0, waiting: [], pinned: false, ...more });
const shows = (items, more) => load().render({ items, side: 'mine', isInBar: true, at: (id) => (id === 'T1' ? 'P5' : id), front: 'T1', folded: [], me, onPin() {}, onGroup() {}, onFold() {}, ...more });
/** The numbers in the order in which they stand, with the names between them. */
const order = (html) => [...html.matchAll(/class="number">(\w+)<|class="grows one-line">([^<]+)<|items__name">(Recent)<|href="#\/mine">(All) (?:<!-- -->)?(\d+)/g)].map(([, ...all]) => all.filter(Boolean).join(' '));

test('what one pinned stands first, then the groups by their names, and then the rest as it moved', () => {
  const items = [one('T1'), one('W2', { pinned: true, group: 'Winter' }), one('T3', { group: 'Winter' }), one('T4', { group: 'Autumn' }), one('T5')];
  assert.deepEqual(order(shows(items)), ['W2', 'Autumn', 'T4', 'Winter', 'T3', 'Recent', 'T1', 'T5']);
  // A group that is folded says what waits in it.
  const folded = shows([one('T1'), one('T3', { group: 'Winter', waiting: ['P7'] })], { folded: ['Winter'] });
  assert.deepEqual([order(folded), folded.includes('Waits')], [['Winter', 'Recent', 'T1'], true]);
  assert.deepEqual(order(shows([one('T1'), one('T5')])), ['T1', 'T5']);
});

test('what another agent put into a group says who did, where one can change it', () => {
  const html = shows([one('T1', { group: 'Winter', grouped_by: ada }), one('T3', { group: 'Winter' })]);
  assert.deepEqual([...html.matchAll(/>by (?:<!-- -->)?([\w-]+)/g)].map(([, name]) => name), ['ada']);
});

test('the bar shows the last ten, and leads to all of them', () => {
  const items = Array.from({ length: 12 }, (_, i) => one(`T${i + 1}`));
  assert.deepEqual(order(shows(items)).slice(-2), ['T10', 'All 12']);
  assert.deepEqual(order(shows(items, { isInBar: false })).slice(-2), ['T11', 'T12']);
  assert.match(shows([], { isInBar: false }), /You are in no open thread or work\./);
});

test('each leads to where one is in it, and a work says how far it is and whose', () => {
  const html = shows([one('T1'), one('W2', { work: { id: 'W2', agent: ada, state: 'blocked', count: 3, done: 1 } }), one('W6', { work: { id: 'W6', agent: me, state: 'held', count: 1, done: 0 } }), one('W7', { work: { id: 'W7', agent: me, state: 'free' } })]);
  assert.deepEqual([...html.matchAll(/<a class="item__opens" href="#\/(\w+)"( aria-current="page")?/g)].map(([, at, front]) => [at, !!front]), [['P5', true], ['W2', false], ['W6', false], ['W7', false]]);
  assert.deepEqual([...html.matchAll(/role="img" aria-label="([^"]+)"/g)].map(([, says]) => says), ['1 of 3 done, and blocked', '0 of 1 done']);
  assert.deepEqual([html.includes('>ada<'), html.includes('robin')], [true, false]);
});

test('among works each says what it is at, and the agents that work for one are a list of their own', () => {
  const work = { id: 'W2', agent: ada, state: 'held', count: 2, done: 1 };
  const at = (more, side = 'works') => /class="item__at[^>]*>(.*?)<\/span>/.exec(shows([one('W2', { work: { ...work, ...more } })], { side }))?.[1].replace(/<[^>]*>/g, '');
  const next = { turn: [{ id: 'W4', title: 'Try it', who: [ada] }] };
  assert.deepEqual([at(next), at(next, 'mine')], ['Now: Try it', undefined]);
  // Whom it waits for and where, what blocks it, and that only its end is left.
  assert.equal(at({ turn: [{ id: 'P8', in: 'W4', who: [me] }, { id: 'P9', in: 'W4', who: [ada] }] }), 'Waits for you at P8, and 1 more');
  assert.equal(at({ state: 'blocked', blockedBy: [{ id: 'W3', ended: true, stands: 'A1 completed it' }, { id: '2027-01-04', ended: false, stands: 'is still to come' }] }), 'Blocked by 2027-01-04, which is still to come');
  assert.equal(at({ turn: [{ id: 'C7', stands: 'waits for A3', who: [] }] }), 'Blocked by C7, which waits for A3');
  assert.equal(at({ state: 'free', done: 2, turn: [{ id: 'W2', title: 'About W2', who: [ada] }] }), 'All steps are done');
  assert.equal(at({ state: 'waits', done: 0, turn: [{ id: 'W2', title: 'About W2', who: [me] }] }), '');
  const agents = [{ ...ada, about: 'The invoices', looked_at: 0, listens: true }];
  assert.match(shows([one('T1')], { side: 'agents', agents }), /My agents[^]*href="#\/A1"[^]*listens[^]*ada[^]*The invoices/);
  assert.match(shows([], { side: 'agents', agents: [] }), /No agent works for you\./);
});
