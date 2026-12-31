// Blocks under each other stand for a page: a block is as high as what is in it and a height of its own below that, and nobody but the code under test keeps the reader's place.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const load = await bundle(`export { keepsPlace } from './place';`);

test('what one reads stays where it is when something new stands further up, and the end stays the end', (t) => {
  const { ResizeObserver, getComputedStyle } = globalThis;
  t.after(() => Object.assign(globalThis, { ResizeObserver, getComputedStyle }));
  const TOP = 50;
  const block = (own, ...children) => ({
    children, own, isConnected: true, position: 'static',
    get height() { return children.reduce((sum, one) => sum + one.height, this.own); },
    get lastElementChild() { return children.at(-1); },
    getBoundingClientRect() { const top = topOf(this); return { top, bottom: top + this.height }; },
  });
  const topOf = (sought) => {
    let y = TOP - line.scrollTop;
    const goes = (one) => one === sought || one.children.some(goes) || ((y += one.own), false);
    return goes(entries) ? y : assert.fail('not in the line');
  };
  const [first, second, third] = [block(0, block(20), block(60)), block(0, block(20), block(300)), block(0, block(20), block(60))];
  const entries = block(0, first, second, third);
  let told;
  let resized;
  const line = {
    lastElementChild: entries, clientHeight: 100, scrollTop: 0, get scrollHeight() { return entries.height; },
    getBoundingClientRect: () => ({ top: TOP }), addEventListener: (_, listener) => { told = listener; }, removeEventListener() {},
  };
  globalThis.getComputedStyle = ({ position, display }) => ({ position, display });
  globalThis.ResizeObserver = class { constructor(listener) { resized = listener; } observe() {} disconnect() {} };
  const reads = [];
  load().keepsPlace(line, (read) => reads.push(read));
  const goTo = (top) => { line.scrollTop = top; told(); };
  const after = (change) => { change(); resized(); return line.scrollTop; };

  assert.equal(after(() => first.children.push(block(40))), 0, 'at the very beginning nothing moves');
  assert.equal(reads.at(-1), first, 'what one reads is told');
  goTo(200);
  assert.equal(after(() => first.children.push(block(30))), 230, 'further up');
  assert.equal(reads.at(-1), second.children[1]);
  assert.equal(after(() => second.children.push(block(70))), 230, 'below the text that one is in');
  assert.equal(after(() => { line.clientHeight = 60; }), 230, 'a field that grows below');
  // The head of what one reads stays at the top, over the end of what is before that.
  const [head, earlier, text] = [block(20), block(30), block(200)];
  head.position = 'sticky';
  head.getBoundingClientRect = () => ({ top: TOP, bottom: TOP + 20 });
  // What a post says itself has no box of its own, so that its head stays over what is below it too.
  const own = Object.assign(block(0, head, earlier, text), { display: 'contents' });
  own.getBoundingClientRect = () => ({ top: 0, bottom: 0 });
  const deep = block(0, own);
  second.children.push(deep);
  goTo(topOf(text) - TOP + line.scrollTop - 10);
  const read = line.scrollTop;
  assert.equal(after(() => own.children.splice(1, 1, block(45))), read + 15, 'behind a head that stays');
  assert.equal(after(() => { text.own += 30; }), read + 15, 'what one is in, which grows');
  second.own = 12;
  goTo(topOf(third) - TOP + line.scrollTop - 6);
  const gap = line.scrollTop;
  assert.equal(after(() => second.children.splice(1, 0, block(35))), gap + 35, 'where nothing is left of what one was in');
  goTo(entries.height - line.clientHeight);
  const end = line.scrollTop;
  assert.equal(after(() => first.children.push(block(25))), end + 25, 'further up, at the end');
  assert.equal(after(() => entries.children.push(block(50))), entries.height, 'the newest, at the end');
});
