// Three heads stand at the top of a line, each as high as its level says, and frames come one by one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`export { barsOf } from './bars';`);
const styled = (begin = {}) => {
  const all = new Map(Object.entries(begin));
  return { getPropertyValue: (name) => all.get(name) ?? '', setProperty: (name, value) => all.set(name, value), removeProperty: (name) => all.delete(name) };
};
const HIGH = 35;

function page(t, { bars = '1', levels = 3 } = {}) {
  const names = ['document', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const before = names.map((name) => [name, globalThis[name]]);
  t.after(() => before.forEach(([name, one]) => { globalThis[name] = one; }));
  const frames = [];
  const line = { style: styled({ '--bars': bars }), getBoundingClientRect: () => ({ left: 0, top: 60, width: 390 }) };
  const heads = Array.from({ length: levels }, (_, i) => {
    const parentElement = { style: styled() };
    const stands = () => Number(parentElement.style.getPropertyValue('--bars') || line.style.getPropertyValue('--bars'));
    const reply = i > 0 && { style: styled({ '--level': String(i + 1) }) };
    const head = { parentElement, matches: (one) => one === '.said__head', closest: (one) => (one === '.reply' ? reply || null : head), getBoundingClientRect: () => ({ top: 60 + i * HIGH * stands(), bottom: 60 + i * HIGH * stands() + HIGH }) };
    return head;
  });
  const elementsFromPoint = (_, y) => heads.filter((one) => { const { top, bottom } = one.getBoundingClientRect(); return top <= y && y < bottom; });
  Object.assign(globalThis, { document: { elementsFromPoint }, matchMedia: () => ({ matches: false }), requestAnimationFrame: (next) => frames.push(next), cancelAnimationFrame: () => { frames.length = 0; } });
  const told = [];
  let now = 0;
  const ends = () => { for (let i = 0; i < 60 && frames.length; i += 1) { now += 16; frames.splice(0).forEach((next) => next(now)); } };
  return { line, heads, told, ends, all: load().barsOf(line, (aside) => told.push(aside)), tops: () => heads.map((one) => one.getBoundingClientRect().top - 60), own: () => heads.map(({ parentElement }) => parentElement.style.getPropertyValue('--bars')).join('') };
}

test('the bars go behind the first one as far as the finger, and stay there once it is lifted', (t) => {
  const { all, heads, line, told, ends, tops, own } = page(t);
  assert.equal(all.areThere(heads[2]), true);
  all.sweep(0.5);
  assert.deepEqual([tops(), line.style.getPropertyValue('--bars')], [[0, 17.5, 35], '1'], 'the rest of the line is laid out at the end');
  all.settle(true);
  ends();
  assert.deepEqual([tops(), line.style.getPropertyValue('--bars'), own(), told], [[0, 0, 0], '0', '', [true]]);
  assert.equal(all.areThere(heads[0]), true, 'all of them are behind that one');
  all.settle(false);
  ends();
  assert.deepEqual([tops(), line.style.getPropertyValue('--bars'), told], [[0, 35, 70], '1', [true, false]]);
});

test('where one bar stands, or none is under the finger, there is nothing to put aside', (t) => {
  const { all, heads } = page(t);
  assert.equal(all.areThere({ closest: () => null }), false);
  assert.equal(all.areThere({ closest: () => ({}) }), false, 'a head further down');
  assert.equal(page(t, { levels: 1 }).all.areThere(heads[0]), false);
  assert.equal(page(t, { bars: '0' }).all.swept(), 1, 'as it was left on this device');
});
