import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from '../views/bundle.mjs';

globalThis.addEventListener = () => {};
globalThis.document = { documentElement: { dataset: {} }, addEventListener() {} };
const { opened, closed, understood } = (await bundle(`export { opened, closed, understood } from '../control/tabs';`))();
const one = (id, at = id, title = id) => ({ id, at, title });
const none = { tabs: [], passing: null, front: null, list: 'waits', isFolded: false, isShut: false, folded: [], side: 'mine', width: 208 };
// Each of these was kept as it was opened.
const has = (...all) => all.reduce((kept, each) => ({ ...opened(kept, each), passing: null }), none);
const shows = ({ tabs, front }) => [tabs.map(({ at }) => at), front];

test('what one opens gets a tab behind the others and comes to the front', () => {
  assert.deepEqual(shows(has(one('T1'), one('W2'))), [['T1', 'W2'], 'W2']);
  assert.deepEqual(opened({ ...none, list: 'work', isFolded: true }, one('T1')), { tabs: [one('T1')], passing: 'T1', front: 'T1', list: 'work', isFolded: true, isShut: false, folded: [], side: 'mine', width: 208 });
});

test('what one only opened gives its tab to the next thing, until it is kept or closed', () => {
  const [kept, passed] = [has(one('T1'), one('T2')), (from, ...all) => all.reduce(opened, from)];
  const two = passed(kept, one('T3'), one('W4'));
  assert.deepEqual([...shows(two), two.passing], [['T1', 'T2', 'W4'], 'W4', 'W4']);
  // What has a tab comes to the front there, and leaves the passing one as it is, which keeps its place too as one is led on in it.
  const back = passed(two, one('T1', 'P9'));
  assert.deepEqual([...shows(back), back.passing], [['P9', 'T2', 'W4'], 'P9', 'W4']);
  assert.deepEqual(shows(passed(back, one('W4', 'P10'), one('T5'))), [['P9', 'T2', 'T5'], 'T5']);
  assert.deepEqual(shows(passed({ ...two, passing: null }, one('T5'))), [['T1', 'T2', 'W4', 'T5'], 'T5']);
  const without = closed(two, 'W4');
  assert.deepEqual([...shows(without), without.passing, closed(two, 'T1').passing], [['T1', 'T2'], 'T2', null, 'W4']);
});

test('a thread has one tab, which keeps its place while another post in it or another name of it comes', () => {
  assert.deepEqual(shows(has(one('T1'), one('W2'), one('T1', 'P7'))), [['P7', 'W2'], 'P7']);
  assert.deepEqual(has(one('T1'), one('W2'), one('T1', 'T1', 'A better name')).tabs, [one('T1', 'T1', 'A better name'), one('W2')]);
});

test('the next tab comes to the front as the one there is closed, and otherwise the front stays', () => {
  const all = has(one('T1'), one('T2'), one('T3'));
  const from = (front) => ({ ...all, front });
  assert.deepEqual(shows(closed(from('T2'), 'T2')), [['T1', 'T3'], 'T3']);
  assert.deepEqual(shows(closed(from('T3'), 'T3')), [['T1', 'T2'], 'T2']);
  assert.deepEqual(shows(closed(from('T3'), 'T1')), [['T2', 'T3'], 'T3']);
  assert.deepEqual(shows(closed(has(one('T1')), 'T1')), [[], null]);
});

test('where one looks among everything has a tab beside what is passing, and gives it to what one goes to', () => {
  const looks = [one('T1'), one('open')].reduce(opened, none);
  assert.deepEqual([...shows(looks), looks.passing], [['T1', 'open'], 'open', 'T1']);
  const gone = opened(looks, one('W2'));
  assert.deepEqual([...shows(gone), gone.passing], [['T1', 'W2'], 'W2', 'W2']);
  assert.deepEqual(shows(opened(looks, one('T1', 'P7'))), [['P7'], 'P7']);
});

test('the page begins as it was last, and anew where nothing is kept or another release wrote it in its own way', () => {
  const last = { ...has(one('T1', 'P7'), one('W2')), passing: 'W2', list: 'work', isFolded: true, folded: ['The summer'], side: 'works', width: 300 };
  assert.deepEqual(understood(JSON.stringify(last)), last);
  // Before a tab could be passing, each stayed, and there were no groups before these, and nothing to choose of one's own.
  assert.deepEqual(understood(JSON.stringify({ ...last, passing: undefined, folded: undefined, side: undefined, width: undefined })), { ...last, passing: null, folded: [], side: 'mine', width: 208 });
  for (const entry of [null, '', '{', 'null', '[]', '{}', JSON.stringify({ ...last, tabs: ['T1'] }), JSON.stringify({ ...last, tabs: [null] }), JSON.stringify({ ...last, front: { id: 'T1' } }), JSON.stringify({ ...last, list: undefined }), JSON.stringify({ ...last, passing: {} }), JSON.stringify({ ...last, folded: [{}] })]) assert.deepEqual(understood(entry), none, `${entry}`);
});
