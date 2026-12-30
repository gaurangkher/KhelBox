import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcade, createTracker} from '../web/engine.js';
import garden from '../games/star-garden.js';
import meteors from '../games/meteor-catch.js';

function body(x, span = .36) {
  const joints = Array.from({length: 33}, () => ({x:0, y:0, confidence:0}));
  for (const [i, offset] of [[11,-.05], [12,.05], [15,-span/2], [16,span/2]]) {
    joints[i] = {x:x + offset, y:.45, confidence:1};
  }
  return joints;
}

test('one player can start alone, with a bystander or with a legacy phone', () => {
  const tracker = createTracker();
  assert.equal(tracker.observe(body(.25), undefined, true).lanes.length, 1);
  assert.equal(tracker.observe(body(.25), body(.75, .11), true).lanes.length, 1);
  assert.equal(tracker.observe(body(.25), body(.75), false).lanes.length, 1);
  assert.deepEqual(tracker.observe(body(.75)).lanes, [[]]);
  tracker.clear();
  assert.equal(tracker.observe(body(.5), body(.51), true).lanes.length, 1);
});

test('players can calibrate in either order and return to the same side after loss', () => {
  const tracker = createTracker();
  const right = body(.75, .4), left = body(.25, .32);
  tracker.observe(body(.25, .11), right, true);
  const both = tracker.observe(right, left, true).lanes;
  assert.equal(both.length, 2);
  assert.deepEqual(tracker.observe(left, right).lanes, both);
  right[15].confidence = 0;
  assert.deepEqual(tracker.observe(right).lanes, [[], [both[1][1]]]);
  assert.deepEqual(tracker.observe([], []).lanes, [[], []]);
  assert.deepEqual(tracker.observe(left).lanes, [both[0], []]);
  tracker.clear();
  assert.equal(tracker.observe(left, [], true).lanes.length, 1);
});

test('split boards share targets and time, with independent dwell and scores', () => {
  const game = createArcade([{...garden, id:'garden', duration:1}]);
  let frame = game.start('garden', 2);
  const seed = frame.shapes[0];
  assert.deepEqual(frame.shapes, frame.second.shapes);
  game.tick(.07, [seed], 1);
  frame = game.tick(.07, [], 1, [seed]);
  assert.equal(frame.second.score, 0);
  frame = game.tick(.07, [], 1, [seed]);
  assert.equal(frame.second.score, 10);
  assert.equal(frame.score, 0);
  assert.deepEqual(frame.shapes[0], seed);
  while (frame.playing) frame = game.tick(.15, [], 1);
  assert.match(frame.message, /Player 2 wins/);
  assert.equal(game.start('garden').second, undefined);
  assert.equal(game.tick(.1, [], 1).score, 0);
});

test('Meteor Catch supports simultaneous scoring and ties', () => {
  const game = createArcade([{...meteors, id:'meteors', duration:1}]);
  const rock = game.start('meteors', 2).shapes[1];
  let frame = game.tick(.02, [rock], 1, [rock]);
  assert.equal(frame.score, 5);
  assert.equal(frame.second.score, 5);
  while (frame.playing) frame = game.tick(.15, [], 1);
  assert.match(frame.message, /Tie/);
});

test('tracker filters jitter and extrapolates lanes to render time', () => {
  const tracker = createTracker();
  tracker.observe(body(.5, .4), undefined, true, [], 1, 1000);
  const at = x => { const b = body(.5, .4); b[15] = {x, y:.45, confidence:1}; return b };
  tracker.observe(at(.3), undefined, false, [], 1, 1033);
  const moving = tracker.observe(at(.36), undefined, false, [], 1, 1066).lanes[0]
    .find(p => p.id === 15);
  const predicted = tracker.predict(1099)[0].find(p => p.id === 15);
  assert.ok(predicted.x > moving.x, 'velocity carries the lane forward');
  const capped = tracker.predict(5000)[0].find(p => p.id === 15);
  assert.ok(capped.x - moving.x <= .2, 'extrapolation horizon is capped');
});
