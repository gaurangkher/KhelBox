import test from 'node:test';
import assert from 'node:assert/strict';
import {lkTrack, downsampleGray} from '../web/flow.js';

function scene(dx, dy) {
  const width = 256, height = 192;
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const prev = {data: new Uint8Array(width * height), width, height};
  for (let i = 0; i < prev.data.length; i++) prev.data[i] = 110;
  for (let y = 65; y < 120; y++)
    for (let x = 70; x < 135; x++) prev.data[y * width + x] = rand() * 255;
  const curr = {data: new Uint8Array(width * height), width, height};
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sx = x - dx, sy = y - dy;
      curr.data[y * width + x] =
        sx >= 0 && sy >= 0 && sx < width && sy < height ? prev.data[sy * width + sx] : 110;
    }
  return [prev, curr];
}

test('optical flow follows a wrist patch between inferences', () => {
  const [prev, curr] = scene(6, -4);
  const [tracked] = lkTrack(prev, curr, [{x: 100, y: 90}]);
  assert.equal(tracked.ok, true);
  assert.ok(Math.abs(tracked.x - 106) < .5, tracked.x);
  assert.ok(Math.abs(tracked.y - 86) < .5, tracked.y);
});

test('optical flow rejects a textureless patch instead of inventing motion', () => {
  const flat = {data: new Uint8Array(256 * 192).fill(128), width: 256, height: 192};
  const [tracked] = lkTrack(flat, flat, [{x: 100, y: 90}]);
  assert.equal(tracked.ok, false);
  assert.equal(tracked.x, 100);
});

test('downsample halves the frame', () => {
  const half = downsampleGray({data: new Uint8Array(256 * 192).fill(200), width: 256, height: 192});
  assert.equal(half.width, 128);
  assert.equal(half.height, 96);
  assert.equal(half.data[0], 200);
});

test('optical flow follows a fast swipe, not just slow drift', () => {
  const [prev, curr] = scene(24, 10);
  const [tracked] = lkTrack(prev, curr, [{x: 100, y: 90}]);
  assert.equal(tracked.ok, true);
  assert.ok(Math.abs(tracked.x - 124) < 1, tracked.x);
  assert.ok(Math.abs(tracked.y - 100) < 1, tracked.y);
});
