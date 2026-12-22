import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcade, createTracker, calibrate} from '../web/engine.js';
import {cameraJoints} from '../web/spatial.js';
import pulse from '../games/pulse-reach.js';

const point = (x,y,wx,wz=0) => ({x,y,z:wz*.3,wx,wy:0,wz,confidence:1});
function body(x=.5, span=.64) {
  const p = Array.from({length:33}, () => ({x:0,y:0,confidence:0}));
  for (const [id,dx] of [[11,-.14],[12,.14],[15,-.5],[16,.5]]) {
    p[id] = point(x+dx*span,.45,dx/.7);
  }
  p[27] = point(x-.08,.93,-.12,.1);
  return p;
}
function hand(wrist, pinch=true) {
  const p = Array.from({length:21}, (_,i) => point(wrist.x,wrist.y,i*.006,.03));
  p[4].wx = p[8].wx + (pinch ? .005 : .06);
  p[8].wz = .02;
  return p;
}
function setup() {
  const arcade = createArcade([{...pulse,id:'pulse'}]);
  const points = body(), bounds = calibrate(points);
  arcade.tracker.observe(points,[],true);
  arcade.start('pulse');
  const tick = (fingers=[]) => {
    const {lanes} = arcade.tracker.observe(points,[],false,fingers);
    return arcade.tick(.15,lanes[0],16/9);
  };
  function aim(x,y,z) {
    points[15] = point(bounds.left+x*(bounds.right-bounds.left),bounds.top+y*(bounds.bottom-bounds.top),-.3,z);
  }
  return {arcade,points,aim,tick};
}

test('camera maps mirrored image and world X together, preserving Z', () => {
  const result = {landmarks:[[{x:.25,y:.3,z:-.2,visibility:.8,presence:.7}]],
    worldLandmarks:[[{x:.4,y:-.8,z:-.15}]]};
  assert.deepEqual(cameraJoints(result)[0][0], {x:.75,y:.3,z:-.2,wx:-.4,wy:-.8,wz:-.15,confidence:.7});
  assert.equal(cameraJoints(result,false)[0][0].wx, .4);
});

test('hand and body world origins are aligned at the wrist, and hidden joints stay missing', () => {
  const {arcade,points,aim,tick} = setup();
  aim(.3,.3,-.2);
  tick([hand(points[15])]);
  const pose = arcade.tracker.poses[0];
  assert.equal(pose.joints.length,33);
  assert.equal(pose.joints[0], null);
  assert.equal(pose.joints[27].world.z,.1);
  assert.ok(Math.abs(pose.joints[15].z+.5)<1e-6);
  assert.equal(pose.hands[0].joints.length,21);
  assert.deepEqual(pose.hands[0].joints[0].world, pose.joints[15].world);
  assert.ok(Math.abs(pose.hands[0].joints[8].world.z+.21)<1e-6);
  assert.ok(pose.hands[0].pinching);
  tick([hand(points[15],false)]);
  assert.equal(arcade.tracker.poses[0].hands[0].pinching,false);
  points[15].confidence = .01;
  tick([hand(points[15])]);
  assert.equal(arcade.tracker.poses[0].hands.length,0);
  arcade.tracker.clear();
  assert.equal(arcade.tracker.poses.length,0);
});

test('four hands stay with their own calibrated player when detection order changes', () => {
  const tracker = createTracker(), a = body(.25,.36), b = body(.75,.36);
  tracker.observe(a,b,true);
  const left = hand(a[15]), right = hand(b[16],false);
  const sample = tracker.observe(b,a,false,[right,hand(a[16]),left,hand(b[15])]);
  assert.deepEqual(sample.fingers,[2,2]);
  assert.ok(tracker.poses[0].hands[0].pinching);
  assert.equal(tracker.poses[1].hands[1].pinching,false);
  a[16].x = b[15].x = .5;
  assert.deepEqual(tracker.observe(a,b,false,[hand(a[16]),left,left]).fingers,[1,0]);
  assert.deepEqual(tracker.observe([],b,false,[right]).visible,[false,true]);
  assert.equal(tracker.poses[0],null);
});

test('Pulse Reach requires depth or pinch, then a shoulder lean even with occluded wrists', () => {
  const {points,aim,tick} = setup();
  aim(.31,.41,0);
  assert.equal(tick().score,0);
  aim(.31,.41,-.32);
  assert.equal(tick().score,10);
  aim(.69,.56,0);
  assert.equal(tick([hand(points[15],false)]).score,10);
  assert.equal(tick([hand(points[15])]).score,20);
  points[15].confidence = points[16].confidence = 0;
  assert.equal(tick().score,20);
  points[11].x -= .085;
  points[12].x -= .085;
  assert.equal(tick().score,30);
});

test('legacy hubs and a mouse can play without inventing depth', () => {
  const {arcade,points,aim,tick} = setup();
  aim(.31,.41,0);
  for (const p of points) delete p.wz;
  assert.equal(tick().score,10);
  assert.equal(arcade.tracker.poses[0].depth,false);
  assert.equal(arcade.tracker.poses[0].joints[15].z,null);
  arcade.tracker.clear();
  arcade.start('pulse');
  assert.equal(arcade.tick(.15,[{x:.31,y:.41}],1).score,10);
});
