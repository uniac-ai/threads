import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { OpenView } from './open';
  export const render = (props) => renderToStaticMarkup(<OpenView {...props} />);`);
const ada = { agent: 'A1', name: 'ada', title: 'ada' };
const shows = (more) => load().render({ sought: '', onSeek() {}, onGo() {}, found: undefined, kind: 'works', onKind() {}, all: 'All works', me: ada, ...more });

test('without words one goes through a kind row by row, and with them what fits stands there by its kind', () => {
  const all = shows();
  assert.deepEqual([...all.matchAll(/aria-selected="(\w+)">(\w+)</g)].map(([, on, kind]) => (on === 'true' ? `*${kind}` : kind)), ['Threads', '*Works', 'Agents', 'Turns']);
  assert.match(all, /All works/);
  const post = { kind: 'post', id: 'P7', in: 'T2', opens: 'the tax', agent: ada, at: 0, under: 'T2' };
  const found = shows({ sought: 'tax', found: [{ name: 'posts', count: 12, items: [post] }] });
  assert.match(found, /Posts, 1 of 12[^]*href="#\/P7"[^]*the tax/);
  assert.ok(!found.includes('All works'));
  assert.match(shows({ sought: 'tax', found: [] }), /Nothing has these words\./);
});
