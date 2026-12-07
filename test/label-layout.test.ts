import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOverlayLabels } from '../src/view-geometry';

test('badges sit one pixel above and left of the first highlighted rect', () => {
  const label = { x: 80, y: 58, width: 18, height: 15 };
  const [first, second] = placeOverlayLabels([label, label], 300, 400);
  assert.deepEqual(first, { x: 61, y: 42 });
  assert.equal(first.y, second.y);
  assert.equal(Math.abs(first.x - second.x), label.width + 1);
});

test('badges stay inside the cropped page and wrap if a row is full', () => {
  const label = { x: -40, y: 3, width: 18, height: 15 };
  assert.deepEqual(placeOverlayLabels([label, label, label], 40, 100),
    [{ x: 0, y: 0 }, { x: 19, y: 0 }, { x: 0, y: 16 }]);
});
