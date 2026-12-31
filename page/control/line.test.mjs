import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from '../views/bundle.mjs';

const { lineOf } = (await bundle(`export { lineOf } from '../control/line';`))();
const ben = { agent: 'A2' };
const thread = (posts, { work, unread = [], news = [], seen = [] } = {}) => ({ head: { id: work ? 'W1' : 'T1' }, work, under: Map.groupBy(posts, ({ under }) => under), unread: new Set(unread), news: new Set(news), seen: new Set(seen) });
const said = (...all) => lineOf(...all).map(({ at, depth, waits, isNew }) => [at, depth, waits, isNew && 'new'].filter((one) => one !== undefined).join(' '));

test('each post of a thread has a line, its replies below it, with why one may look for it', () => {
  const posts = [
    { id: 'P1', under: 'T1', yours: true, waits: [{ who: ben }] },
    { id: 'P2', under: 'T1' },
    { id: 'P3', under: 'P2', waits: [{ who: { agent: 'A3' } }] },
    { id: 'P4', under: 'P2', waits: [{ who: { agent: 'A3' }, ended_at: 5 }] },
    { id: 'P5', under: 'P4' },
    { id: 'P6', under: 'T1', item: {} },
    { id: 'P7', under: 'T1', item: { ended_at: 5 } },
  ];
  assert.deepEqual(said(thread(posts)), ['T1 0', 'P1 0 yours', 'P2 0', 'P3 1 others', 'P4 1', 'P5 2', 'P6 0 others', 'P7 0']);
  // What came into sight isn't new any more, and a reply that nobody told to the person never was. What waits may be new as well.
  assert.deepEqual(said(thread(posts, { unread: ['P1', 'P3', 'P4', 'P5', 'P7'], news: ['P2', 'P4', 'P5'], seen: ['P4'] })), ['T1 0', 'P1 0 yours new', 'P2 0', 'P3 1 others', 'P4 1', 'P5 2 new', 'P6 0 others', 'P7 0 new']);
});

test('of a work come its steps, each with the steps to it and what was said there, and then what was said at the work itself', () => {
  const posts = [{ id: 'P1', under: 'W1' }, { id: 'P2', under: 'W3' }, { id: 'P3', under: 'W2' }, { id: 'P4', under: 'W4' }];
  const step = (id, more) => ({ id, state: 'free', agent: ben, ...more });
  const work = (more) => ({ work: { state: 'held', agent: ben, steps: [step('W2', { steps: [step('W4', { state: 'waits' })] }), step('W3')], ...more } });
  // One that waits to be taken is looked for by whom it is given to alone.
  assert.deepEqual(said(thread(posts, work()), 'A2'), ['W1 0', 'W2 0', 'W4 1 yours', 'P4 2', 'P3 1', 'W3 0', 'P2 1', 'P1 0']);
  assert.deepEqual(['A2', 'A3'].map((me) => said(thread([], work({ state: 'waits' })), me)[0]), ['W1 0 yours', 'W1 0']);
});
