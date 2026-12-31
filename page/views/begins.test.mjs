import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const { thread, agent } = (await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { AgentView } from './agent'; import { ThreadView } from './thread';
  export const thread = (props) => renderToStaticMarkup(<ThreadView {...props} />); export const agent = (props) => renderToStaticMarkup(<AgentView {...props} />);`))();
const [ada, ben] = [['A1', 'ada'], ['A2', 'ben']].map(([number, name]) => ({ agent: number, name, title: name, looked_at: Date.now(), listens: true, ended: false, token_at: null }));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('a thread begins with what it is about now, and with what is not answered there', () => {
  const at = Date.now();
  const posts = [
    { id: 'P1', under: 'T1', at, agent: ada, text: 'The old plan.', role: 'earlier' }, { id: 'P2', under: 'T1', at, agent: ben, text: '# May it?', waits: [{ who: ada, ended_at: null }], yours: true },
    { id: 'P3', under: 'T1', at, agent: ben, text: 'The new plan.', role: 'description' }, { id: 'P4', under: 'P1', at, agent: ben, text: 'Why not sooner?' },
  ];
  const all = new Map(posts.map((post) => [post.id, post]));
  const shown = text(thread({
    thread: { head: { id: 'T1', title: 'A thread', opener: ada, opened_at: at, closed_at: null, references: [] }, members: [], standsAt: () => ({ member: true, subscribed: [] }), unfinished: ['P2'], marks: [], posts: all, under: Map.groupBy(posts, (post) => post.under), news: new Set(), unread: new Set(), calls: new Set(), open: new Set(['P1']), timeline: [['open', 'P1'], ['post', 'P2'], ['describe', 'P3']].map(([did, post]) => ({ did, post, at, agent: all.get(post).agent })) },
    descriptions: [all.get('P3'), all.get('P1')], sending: [], failed: null, me: ada, begun: new Map(), act: () => null, reactions: [], refused: null, line: [], went: null, isPinned: false,
  }));
  // What held before stands where it was said, with what was answered there, and what holds now only above.
  assert.match(shown, /ben .* P3 The new plan\. .*Unanswered P2 May it\? Waits for you .* You began the thread, .* The old plan\. .* P4 Why not sooner\? .* P2 May it\? .* A2 renewed what the thread is about ,/);
  assert.equal(shown.split('The new plan.').length, 2, shown);
});

test('the lists of an agent begin with what it is for, then what waits for it, and of what it has none nothing stands there', () => {
  const work = { kind: 'work', id: 'W1', title: 'The tax', agent: ada, state: 'held', count: 1, done: 0, turn: [{ id: 'W2', title: 'It is in each line', who: [ada] }], moved_at: Date.now() };
  const list = (name, ...items) => ({ name, items, count: items.length });
  const shown = text(agent({ me: ben, failed: null, part: 'lists', onPart() {}, whose: { card: { ...ada, parent: ben, about: 'The invoices' }, lists: [
    list('unanswered', { kind: 'post', id: 'P4', under: 'T1', in: 'T1', at: Date.now(), agent: ben, opens: 'Is it right?', waits: [{ who: ada, ended_at: null }] }), list('works', work), list('asked'), list('recent'), { ...list('children', { ...ben, kind: 'agent' }), count: 101 },
  ] } }));
  assert.match(shown, /ada .*Map Lists .*listens The invoices Works for ben \(A2\) Unanswered P4 waits for A1 Is it right\? You, .*, in T1 Works W1 0 of 1 done The tax Now: It is in each line .* Works for it, 1 of 101 .*ben listens/);
  assert.ok(!/Asked|Recent/.test(shown), shown);
});
