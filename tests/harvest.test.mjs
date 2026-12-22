import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcade} from '../web/engine.js';
import {view3D, sweep} from '../web/geometry.js';
import harvest from '../games/sky-harvest.js';

const wide = 16/9;
const fruit = frame => frame.shapes.filter(s => s.type === 'mesh' && s.radius);
function setup(count = 1, aspect = wide) {
  const game = createArcade([{...harvest, id: 'sky-harvest'}], () => .5);
  let frame = game.start('sky-harvest', count);
  for (let i = 0; i < 8; i++) frame = game.tick(.1, [], aspect);
  return {game, frame};
}

test('perspective scales the radius and lit geometry rotates and culls back faces', () => {
  const view = view3D(2);
  const pose = {x:.5, y:.5, z:1.6, radius:.2};
  const model = {vertices:[[-1,-1,0],[0,1,0],[1,-1,0]], faces:[[0xffdd11,0,1,2]]};
  const face = view.mesh(model, pose);
  assert.equal(face.radius, .1);
  assert.equal(face.faces.length, 1);
  assert.deepEqual(face.faces[0].slice(1,3), [.45,.4]);
  assert.equal(view.mesh(model, {...pose,yaw:Math.PI}).faces.length, 0);
  assert.notDeepEqual(view.mesh(model, {...pose,roll:.6}).faces, face.faces);
});

test('sweep tests the finite path and respects board aspect', () => {
  const target = {x:.5, y:.5};
  const path = aspect => sweep({x:0,y:.5},{x:.42,y:.5},aspect);
  assert.equal(path(2).crosses(target,.1), false);
  assert.equal(path(.8).crosses(target,.1), true);
  assert.equal(sweep(target,target,1).crosses(target,.1), false);
});

test('a single fast swipe can split two fruit, score a combo and never reslice the halves', () => {
  const {game,frame} = setup();
  const [a,b] = fruit(frame);
  const y = (a.y + b.y)/2;
  const left = [{x:.01,y}], right = [{x:.99,y}];
  game.tick(.01, left, wide);
  const cut = game.tick(.01, right, wide);
  assert.equal(cut.score, 25);
  assert.equal(fruit(cut).length, 4);
  assert.ok(cut.shapes.some(s => s.text === '2×  +15'));
  assert.equal(game.tick(.01, left, wide).score, 25);
  assert.equal(game.start('sky-harvest').score, 0);
});

test('resting hands, different wrists and tracking gaps cannot produce a swipe', () => {
  const {game, frame} = setup();
  const pos = fruit(frame)[0];
  const left = {x:0,y:pos.y,id:15}, right = {x:1,y:pos.y,id:16};
  game.tick(.01, [pos], wide);
  assert.equal(game.tick(.01, [pos], wide).score, 0);
  game.tick(.01, [left], wide);
  assert.equal(game.tick(.01, [right], wide).score, 0);
  game.clearInput();
  assert.equal(game.tick(.01, [{...left,id:16}], wide).score, 0);
  game.tick(.01, [], wide);
  assert.equal(game.tick(.01, [right], wide).score, 0);
});

test('a touch flick completed between renders still counts on a narrow board', () => {
  const {game, frame} = setup(1,.8);
  const p = fruit(frame)[0];
  const path = Array.from({length:50}, (_,i) => ({x:p.x-.1+i*.004,y:p.y,id:3}));
  assert.equal(game.tick(.016, [], .8, [], path).score, 10);
});

test('split screen uses separate swipe histories and scores', () => {
  const {game,frame} = setup(2,.9);
  const p = fruit(frame)[0];
  game.tick(.01, [], .9, [{x:p.x-.18,y:p.y}]);
  const hit = game.tick(.01, [], .9, [{x:p.x+.18,y:p.y}]);
  assert.equal(hit.score, 0);
  assert.equal(hit.second.score, 10);
  assert.equal(fruit(hit).length, 2);
  assert.equal(fruit(hit.second).length, 3);
});
