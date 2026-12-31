// Where one is led to a reply its field takes the cursor, and where one is half written it doesn't.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { WritingView } from './writing';
  export const render = (props) => renderToStaticMarkup(<WritingView {...props} />);`);

test('a reply takes the cursor where one is led to it', (t) => {
  const { matchMedia } = globalThis;
  t.after(() => { globalThis.matchMedia = matchMedia; });
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const plain = { draft: { acts: [], text: 'Tonight' }, actions: [], idle: [], names: [], items: [], news: 0, refused: null, ends: null };
  for (const led of [true, false]) assert.equal(load().render({ ...plain, led, onCancel: () => {} }).includes('takes-cursor'), led);
});

test('a text that is not kept says why, right at its field', (t) => {
  const { matchMedia } = globalThis;
  t.after(() => { globalThis.matchMedia = matchMedia; });
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const plain = { draft: { acts: [], text: 'Tonight' }, actions: [], idle: [], names: [], items: [], news: 0, refused: null, ends: null, led: false };
  const said = (unkept) => load().render({ ...plain, unkept }).match(/role="status">([^<]*)</)[1];
  assert.deepEqual([said(undefined), said('an email address')], ['', 'Not kept while it holds an email address. ']);
});

test('who wrote where something is new is told so, beside what was refused', (t) => {
  const { matchMedia } = globalThis;
  t.after(() => { globalThis.matchMedia = matchMedia; });
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const plain = { draft: { acts: [], text: '' }, actions: [], idle: [], names: [], items: [], news: 0, refused: null, ends: null, led: false };
  const said = (more) => [...load().render({ ...plain, ...more }).matchAll(/<p role="(\w+)">(.*?)<\/p>/g)].map(([, role, words]) => [role, words.replaceAll('<!-- -->', '')]);
  assert.deepEqual([said({}), said({ news: 1 }), said({ news: 2 }), said({ refused: 'T1 is closed.' })], [[], [['status', 'A post here is new to you.']], [['status', '2 posts here are new to you.']], [['alert', 'Not sent: T1 is closed.']]]);
});

test('what a reply stands under can end with it, and where that waits for the person this comes first once there are words', (t) => {
  const { matchMedia } = globalThis;
  t.after(() => { globalThis.matchMedia = matchMedia; });
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const buttons = (ends, text) => [...load().render({ draft: { acts: [], text }, actions: [], idle: [], names: [], items: [], news: 0, refused: null, ends, led: false, isReply: true, onCancel: () => {} }).matchAll(/<x-button class="(\w+)">([^<]*)</g)].map(([, variant, words]) => `${words}${variant === 'primary' ? '*' : ''}`).slice(1);
  assert.deepEqual([buttons('ack', ''), buttons('ack', 'Yes.'), buttons('close', ''), buttons('close', 'Yes.'), buttons(null, 'Yes.')], [['Reply*', 'Ack'], ['Reply', 'Reply and ack*'], ['Close', 'Reply*'], ['Reply and close', 'Reply*'], ['Reply*']]);
});
