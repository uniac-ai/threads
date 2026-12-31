// Replies under each other stand for a page: each has a height, and frames come one by one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`export { stepsOf } from './steps';`);
const styled = (begin = {}) => {
  const all = new Map(Object.entries(begin));
  return { getPropertyValue: (name) => all.get(name) ?? '', setProperty: (name, value) => all.set(name, value), removeProperty: (name) => all.delete(name) };
};

/** P1 at the top, with P2 > P3 > P4 and P5 under it, and P6 far below. */
function page(t, { still = false, swept = '0', step = '7px' } = {}) {
  const names = ['getComputedStyle', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const before = names.map((name) => [name, globalThis[name]]);
  t.after(() => before.forEach(([name, one]) => { globalThis[name] = one; }));
  const frames = new Map();
  let [number, now] = [0, 0];
  Object.assign(globalThis, {
    getComputedStyle: () => styled({ '--step': step, '--aside': '5px' }), matchMedia: () => ({ matches: still }),
    requestAnimationFrame: (next) => { frames.set(number += 1, next); return number; }, cancelAnimationFrame: (one) => frames.delete(one),
  });
  const box = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, height: bottom - top }) });
  const list = (top, bottom, ...children) => ({ ...box(top, bottom), style: styled(), children, firstElementChild: children[0], matches: (one) => one === '.replies' });
  const reply = (level, top, bottom, below) => {
    const own = { style: styled(), matches: () => false };
    const li = { ...box(top, bottom), style: styled({ '--level': String(level) }), firstElementChild: own, lastElementChild: below ?? own };
    own.closest = () => li;
    return li;
  };
  const p4 = reply(4, 80, 120);
  const p3 = reply(3, 40, 120, list(80, 120, p4));
  const p2 = reply(2, 0, 120, list(40, 120, p3));
  const [p5, p6] = [reply(2, 120, 160), reply(2, 5000, 5040)];
  const root = list(0, 5040, p2, p5, p6);
  const line = { ...box(0, 200), style: styled({ '--swept': swept }), querySelectorAll: () => [root] };
  const told = [];
  const steps = load().stepsOf(line, (aside) => told.push(aside));
  const ends = () => { for (let i = 0; i < 60 && frames.size; i += 1) { const all = [...frames.values()]; frames.clear(); now += 16; all.forEach((next) => next(now)); } };
  /** By how much what each says itself is moved, and where the lines beside replies stand. */
  const shifts = () => [p2, p3, p4, p5, p6].map((one) => one.firstElementChild.style.getPropertyValue('--shift')).join(' ');
  const lines = () => [root, p2.lastElementChild, p3.lastElementChild].map((one) => one.style.getPropertyValue('--line')).join(' ');
  return { steps, line, told, ends, shifts, lines, reads: (one) => steps.reads(one.firstElementChild), p2, p3, p4, root, away: { closest: () => null, matches: () => false } };
}

test('what is in sight goes with the steps, and is laid out anew only at the end', (t) => {
  const { steps, line, told, ends, shifts, lines, reads, p4 } = page(t);
  reads(p4);
  assert.equal(shifts(), '    ', 'in steps nothing is moved');
  steps.sweep(0.5);
  assert.equal(shifts(), '-3.5px -7px -8px -3.5px ', 'halfway from its step, 7, 14 and 21, to the edge or, where one reads, one step in');
  assert.equal(lines(), '-2px 1.5px 7px');
  assert.deepEqual([line.style.getPropertyValue('--swept'), told], ['0', []]);
  steps.settle(true);
  ends();
  assert.deepEqual([line.style.getPropertyValue('--swept'), told, steps.swept()], ['1', [true], 1]);
  assert.equal(shifts(), '0px 0px 5px 0px ', 'from where it is laid out at the edge then');
  assert.equal(lines(), '-4px -4px 0px');
  steps.sweep(3);
  assert.equal(steps.swept(), 1, 'no further than all steps');
  steps.settle(false);
  ends();
  assert.deepEqual([shifts(), lines(), line.style.getPropertyValue('--swept'), told], ['    ', '  ', '0', [true, false]]);
});

test('once the steps are aside, what one reads stands one step in, and what is below it further', (t) => {
  const { ends, shifts, reads, p2, p3, steps, root, away } = page(t, { swept: '1' });
  reads(p2);
  assert.equal(shifts(), '5px 10px 15px 5px ', 'what this device keeps is there from the start');
  reads(p3);
  ends();
  assert.equal(shifts(), '0px 5px 10px 0px ');
  steps.reads(root);
  ends();
  assert.equal(shifts(), '5px 10px 15px 5px ', 'where replies begin, the first of them is read');
  reads(p3);
  steps.reads(away);
  ends();
  assert.equal(shifts(), '5px 10px 15px 5px ', 'in what isn\'t under anything');
});

test('without motion all stand in their places at once, and a wide page has no steps', (t) => {
  const { steps, told, ends, shifts, reads, p2 } = page(t, { still: true });
  reads(p2);
  steps.settle(true);
  ends();
  assert.deepEqual([shifts(), told], ['5px 10px 15px 5px ', [true]]);
  assert.equal(steps.areThere(), true);
  const wide = page(t, { step: '', swept: '1' });
  wide.reads(wide.p3);
  wide.ends();
  assert.deepEqual([wide.steps.areThere(), wide.shifts()], [false, '    ']);
});
