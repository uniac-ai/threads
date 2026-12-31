import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { FrameView } from './frame'; import { Bar, ThreadRow } from './parts';
  export const render = (props) => renderToStaticMarkup(<FrameView {...props} list={props.threads.map((thread) => <ThreadRow key={thread.id} thread={thread} />)} pages={props.pages.map((page) => ({ ...page, page: <><Bar title="Its own head" />{page.at}</> }))} />);`);
const me = { agent: 'A9', name: 'robin', title: 'robin' };
const thread = (id, more) => ({ id, title: `About ${id}`, opener: me, written_at: 0, unfinished: 0, new: 0, waiting: [], ...more });
const tab = (id, at = id) => ({ id, at, title: `About ${id}` });
const shows = (more) => load().render({
  screen: 'waits', side: 'works', width: 208, isShut: false, isFolded: false, isBeside: true, isOpened: true, tabs: [{ ...tab('T1', 'P5'), news: { new: 2, waiting: [] } }, { ...tab('T2'), news: { new: 1, waiting: ['P8'] } }, tab('W3')], front: tab('T1', 'P5'), pages: [{ at: 'P5', isFront: true }, { at: 'T2', isFront: false }],
  threads: [thread('T2'), thread('T1'), thread('T4')], mine: 'My own', me, begin: false, counts: { waits: 2, told: 1, updates: 0, asked: 0 }, github: 'example', stale: null, ...more,
});
const links = (html) => [...html.matchAll(/<a [^>]*href="#\/(\w+)"[^>]*>/g)].map(([all, place]) => (all.includes('aria-current') ? `*${place}` : place));
const within = (html, from, to) => html.split(from)[1].split(to)[0];

test('each thing that stands open has a tab, and the one in front is marked there and in the list', () => {
  const html = shows();
  assert.deepEqual(links(within(html, '<header class="tabs">', '</ul>')), ['*P5', 'T2', 'W3']);
  assert.deepEqual([...within(html, 'class="sides"', '</div>').matchAll(/aria-label="([^"]+)" aria-selected="(\w+)"/g)].map(([, ...one]) => one), [['My items', 'false'], ['Works', 'true'], ['Agents', 'false']]);
  assert.deepEqual(links(within(html, 'pane--list', '</div>')), ['T2', '*T1', 'T4']);
  assert.deepEqual([...html.matchAll(/class="(tab__mark[^"]*)" aria-label="([^"]+)"/g)].map(([, , says]) => says), ['Waits for you']);
});

test('what was in front stays in the page behind, and none has a head of its own', () => {
  const html = shows();
  assert.deepEqual([...html.matchAll(/<div class="page"( hidden="")?>(\w+)/g)].map(([, hidden, at]) => [at, !!hidden]), [['P5', false], ['T2', true]]);
  assert.ok(!html.includes('Its own head'));
  assert.match(shows({ tabs: [], front: null, pages: [] }), /What you open stands here\./);
  assert.match(within(shows({ tabs: [], front: null, pages: [], begin: 'Connect a computer' }), 'pane__none', '</div>'), /^">Connect a computer$/);
});

test('the list goes where it was closed, and where there is no room for tabs the page has its head and the bell', () => {
  assert.ok(!shows({ isShut: true }).includes('pane--list'));
  const alone = shows({ isBeside: false, isShut: true, tabs: [], pages: [{ at: 'P5', isFront: true }] });
  assert.ok(alone.includes('pane--list') && !alone.includes('class="tabs"'));
  assert.match(alone, /<header class="bar">[^]*Its own head[^]*Notifications[^]*<\/header>/);
});

test('the tab whose place the next thing takes is told from those that stay', () => {
  const html = shows({ passing: 'T2' });
  assert.deepEqual([...html.matchAll(/<li class="(tab[^"]*)"/g)].map(([, name]) => name), ['tab tab--front', 'tab tab--passing', 'tab']);
  assert.equal(html.split('Press here to keep it').length, 2);
});
