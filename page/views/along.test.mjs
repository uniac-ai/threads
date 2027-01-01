import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along, besideAt, movedUp } from './along.ts';

test('what one reads and the line beside it lead to each other, also where they are spread in another way', () => {
  const points = [{ read: 0, line: 0 }, { read: 100, line: 40 }, { read: 100, line: 50 }, { read: 500, line: 60 }];
  assert.deepEqual([-5, 0, 50, 300, 500, 900].map((at) => along(points, at, 'read')), [0, 0, 20, 55, 60, 60]);
  assert.deepEqual([0, 20, 45, 55, 70].map((at) => along(points, at, 'line')), [0, 50, 100, 300, 500]);
  assert.equal(along([], 5, 'read'), 0);
});

test('what one reads stands as far down the line as in the whole, and a line longer than its room goes along under it', () => {
  // A line of 2000 in a room of 500, of which 40 are in sight, from its beginning over its middle to its end.
  const stands = (from, part) => { const up = movedUp(from, 40, part, 2000, 500); return [up, from - up]; };
  assert.deepEqual(stands(0, 0), [0, 0]);
  assert.deepEqual(stands(980, 0.5), [750, 230]);
  assert.deepEqual(stands(1960, 1), [1500, 460]);
  // It never leaves room beyond its own ends, also where what is in sight there is much of the whole and little of the line.
  assert.deepEqual(stands(10, 0.1), [0, 10]);
  assert.deepEqual(stands(1955, 0.9), [1500, 455]);
  // A line that has room for all of it stays.
  assert.deepEqual([movedUp(0, 100, 0, 500, 500), movedUp(400, 100, 1, 500, 500)], [0, 0]);
});

test('the list stands beside the pointer wherever that goes along the line', () => {
  // A list of 200 in a room of 900.
  assert.deepEqual([350, 450, 549, 600, 900, 918].map((pointer) => besideAt(350, 200, pointer, 900)), [326, 350, 373, 424, 700, 700]);
  assert.deepEqual([340, 10, -18].map((pointer) => besideAt(350, 200, pointer, 900)), [316, 0, 0]);
  // One as high as the room stays.
  assert.deepEqual([0, 450, 900].map((pointer) => besideAt(0, 900, pointer, 900)), [0, 0, 0]);
});
