// A finger comes as events, and the steps only note what they are told.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`export { onSwipe } from './swipe';`);

function page(t, { there = true, bars } = {}) {
  const { getComputedStyle, getSelection } = globalThis;
  t.after(() => Object.assign(globalThis, { getComputedStyle, getSelection }));
  Object.assign(globalThis, { getComputedStyle: ({ overflowX = 'visible' }) => ({ overflowX }), getSelection: () => ({ isCollapsed: true }) });
  const [listeners, told] = [{}, []];
  const line = { ownerDocument: { addEventListener: (type, listener) => { listeners[type] = listener; }, removeEventListener: (type) => { delete listeners[type]; } }, contains: ({ outside }) => !outside };
  const text = { scrollWidth: 300, clientWidth: 300, parentElement: line, closest: () => null };
  let swept = 0;
  const steps = { areThere: () => there, swept: () => swept, sweep: (to) => { swept = Math.min(1, Math.max(0, to)); }, settle: (aside) => { told.push(aside); swept = Number(aside); } };
  const leave = load().onSwipe(line, [...(bars ? [{ areThere: bars, swept: () => 0, sweep: () => {}, settle: () => told.push('bars') }] : []), steps]);
  let now = 0;
  const does = (type, touches, target = text) => {
    let kept = false;
    listeners[type]({ touches: touches.map(([clientX, clientY]) => ({ clientX, clientY })), target, timeStamp: now, cancelable: true, preventDefault: () => { kept = true; } });
    return kept;
  };
  /** A finger that goes from one point to the next, each `wait` later, and then up. */
  const drag = (points, { target, wait = 100, lifts = 100 } = {}) => {
    does('touchstart', [points[0]], target);
    const kept = points.slice(1).map((point) => { now += wait; return does('touchmove', [point]); });
    const held = swept;
    now += lifts;
    does('touchend', []);
    return { held, kept };
  };
  return { listeners, told, drag, leave, text };
}

test('the steps go aside as far as the finger, and on to the nearer end once it is lifted', (t) => {
  const { told, drag } = page(t);
  assert.deepEqual(drag([[200, 300], [190, 300], [172, 301]]), { held: 18 / 72, kept: [true, true] }, 'from where it began to go sideways');
  assert.equal(drag([[200, 300], [190, 300], [145, 300]]).held, 45 / 72);
  assert.equal(drag([[100, 300], [110, 300], [128, 300]]).held, 1 - 18 / 72);
  assert.equal(drag([[100, 300], [110, 300], [300, 300]]).held, 0);
  assert.deepEqual(told, [false, true, true, false]);
});

test('a quick finger is enough, wherever it stops', (t) => {
  const { told, drag } = page(t);
  assert.ok(drag([[200, 300], [190, 300], [175, 300]], { wait: 16, lifts: 10 }).held < 0.5);
  drag([[200, 300], [210, 300], [225, 300]], { wait: 16, lifts: 10 });
  assert.deepEqual(told, [true, false]);
});

test('what isn\'t meant for the steps leaves them alone', (t) => {
  const { listeners, told, drag, leave, text } = page(t);
  const aside = [[200, 300], [180, 300], [120, 300]];
  const others = [
    [[[200, 300], [185, 285], [120, 240]]], [[[12, 300], [40, 300], [140, 300]]], [aside, { ...text, outside: true }],
    [aside, { ...text, scrollWidth: 700, overflowX: 'auto' }], [aside, { ...text, closest: () => ({}) }],
  ];
  for (const [points, target] of others) assert.deepEqual(drag(points, { target }), { held: 0, kept: [false, false] });
  assert.deepEqual(told, []);
  leave();
  assert.deepEqual(listeners, {});
  assert.deepEqual(page(t, { there: false }).drag(aside), { held: 0, kept: [false, false] }, 'on a wide page');
});

test('a finger on the bars moves those, and anywhere else the steps', (t) => {
  const { drag, told, text } = page(t, { bars: ({ isBar }) => !!isBar });
  drag([[200, 300], [190, 300], [100, 300]], { target: { ...text, isBar: true } });
  drag([[200, 300], [190, 300], [100, 300]]);
  assert.deepEqual(told, ['bars', true]);
});
