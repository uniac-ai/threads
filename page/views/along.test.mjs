import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along } from './along.ts';

test('what one reads and the line beside it lead to each other, also where they are spread in another way', () => {
  const points = [{ read: 0, line: 0 }, { read: 100, line: 40 }, { read: 100, line: 50 }, { read: 500, line: 60 }];
  assert.deepEqual([-5, 0, 50, 300, 500, 900].map((at) => along(points, at, 'read')), [0, 0, 20, 55, 60, 60]);
  assert.deepEqual([0, 20, 45, 55, 70].map((at) => along(points, at, 'line')), [0, 50, 100, 300, 500]);
  assert.equal(along([], 5, 'read'), 0);
});
