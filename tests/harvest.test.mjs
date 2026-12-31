import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcade} from '../web/engine.js';
import {view3D, sweep} from '../web/geometry.js';
import harvest from '../games/sky-harvest.js';

const wide = 16/9;
const fruit = frame => frame.shapes.filter(s => s.type === 'fruit' && s.radius);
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

// Drive the same calibrated pose and hand inputs as a phone hub. Offsets are
// measured from the projected fruit centers in board-height units.
function trackedHarvest() {
  const {game, frame} = setup();
  const targets = fruit(frame).sort((a,b) => a.x-b.x);
  const body = Array(33).fill(null);
  const point = (x,y,wx,wz=0) => ({x,y,wx,wy:0,wz,confidence:1});
  body[11] = point(.4,.4,-.2);
  body[12] = point(.6,.4,.2);
  body[15] = point(.15,.4,-.7);
  body[16] = point(.85,.4,.7);
  game.tracker.observe(body, [], true);
  let latest, time = 0;
  const sample = (ms, ...moves) => {
    body[15] = body[16] = null;
    const hands = [];
    for (const {id, target = id-15, x, y=0, z=0, palmY, palmZ=0} of moves) {
      const p = targets[target];
      const wrist = body[id] = point(.5 + (p.x+x/wide-.5)*.7*1.14,
        .4 + ((p.y+y)*1.06-.48)*.7, id === 15 ? -.3 : .3, z*.4);
      if (palmY == null) continue;
      const hand = Array.from({length:21}, () => point(wrist.x,wrist.y,0));
      for (const i of [5,9,13,17]) {
        hand[i].y += 2*(palmY-y)*.7*1.06;
        hand[i].wz = palmZ*.8;
      }
      hands.push(hand);
    }
    const {lanes} = game.tracker.observe(body,[],false,hands,4/3,time += ms);
    latest = lanes[0];
    return latest;
  };
  const draw = (dt=.01) => game.tick(dt,latest,wide);
  const tick = (...moves) => { sample(33,...moves); return draw() };
  return {game,tick,sample,draw};
}

test('both palms can slice simultaneously while wrists miss, even if detection order changes', () => {
  const {tick} = trackedHarvest();
  const move = (id,x) => ({id,x,y:.17,palmY:.08,z:-.6});
  assert.equal(tick(move(15,-.18),move(16,.18)).score,0);
  const hit = tick(move(16,-.18),move(15,.18));
  assert.equal(hit.score,25);
  assert.equal(fruit(hit).length,4);
  const rings = hit.shapes.filter(s => s.type === 'ring');
  assert.equal(new Set(rings.map(s => s.color)).size,2);
});

test('a shoulder-relative reach widens the cut using palm depth, while wrist fallback still works', () => {
  for (const [palmZ, expected] of [[0,0],[-.3,10]]) {
    const {tick} = trackedHarvest();
    const move = x => ({id:16,x,y:.2,z:-.45,palmY:.13,palmZ});
    tick(move(-.18));
    assert.equal(tick(move(.18)).score,expected);
  }
  const {tick} = trackedHarvest();
  tick({id:15,x:-.18,y:.13,z:-.8});
  assert.equal(tick({id:15,x:.18,y:.13,z:-.8}).score,10);
});

test('crossing palms and wrists can only score once on the same fruit', () => {
  const {tick} = trackedHarvest();
  const move = (id,x) => ({id,x,target:0,palmY:.03,z:-.6});
  tick(move(15,-.18), move(16,.18));
  const hit = tick(move(15,.18), move(16,-.18));
  assert.equal(hit.score,10);
  assert.equal(fruit(hit).length,3);
});

test('palm loss, paused tracking and small hand jitter cannot create cuts', () => {
  const {game,tick} = trackedHarvest();
  const move = palmY => ({id:15,x:0,y:.18,palmY});
  tick(move(.17));
  assert.equal(tick(move(undefined)).score,0);
  assert.equal(tick(move(-.17)).score,0);
  game.clearInput();
  assert.equal(tick(move(.17)).score,0);
  game.clearInput();
  tick(move(0));
  assert.equal(tick(move(.006)).score,0);
});

test('both fast palm reversals between draws score, with no repeated cuts on the next draw', () => {
  const {sample,draw} = trackedHarvest();
  const hand = (id,x) => ({id,x,y:.2,palmY:.02});
  sample(16,hand(15,-.18),hand(16,.18));
  sample(16,hand(16,-.18),hand(15,.18));
  sample(16,hand(15,-.18),hand(16,.18));
  assert.equal(draw(.048).score,25);
  assert.equal(draw(.016).score,25);
});

test('filter damps resting jitter while the other hand follows a fast movement in one sample', () => {
  const {sample,draw} = trackedHarvest();
  const hand = (id,x) => ({id,x,y:.24,palmY:.22});
  const [a,b] = sample(33,hand(15,0),hand(16,0));
  draw();
  for (let i=1; i<=12; i++) {
    const x = i%2 ? .007 : -.007;
    const [steady,fast] = sample(33,hand(15,x),hand(16,x*20));
    assert.ok(Math.abs(steady.x-a.x)*wide < .003);
    assert.ok(Math.abs((fast.x-b.x)*wide - x*20) < 1e-6);
    assert.equal(draw().score,0);
  }
});

test('a stalled feed or loss of just one hand between renders breaks its path', () => {
  const {sample,draw} = trackedHarvest();
  const hand = x => ({id:15,x,palmY:0});
  const other = {id:16,x:.2};
  sample(33,hand(-.2),other);
  draw();
  sample(400,hand(.2),other);
  assert.equal(draw().score,0);
  sample(20,other);
  sample(20,hand(-.2),other);
  assert.equal(draw().score,0);
  sample(20,hand(.2),other);
  assert.equal(draw().score,10);
});

test('multiple noisy samples do not add up to a swipe, even during a slow render', () => {
  const {sample,draw} = trackedHarvest();
  for (let i=0; i<8; i++) sample(16,{id:15,x:i%2 ? .006 : -.006,palmY:0});
  assert.equal(draw(.128).score,0);
});

test('six fruit kinds with distinct whole and cut models', async () => {
  const {harvest3D} = await import('../web/harvest.js');
  assert.equal(harvest3D.whole.length, 6);
  assert.equal(harvest3D.halves.length, 6);
  for (const model of [...harvest3D.whole, ...harvest3D.halves]) {
    assert.ok(model.faces.length > 200, 'fine mesh, not low-poly');
    assert.ok(model.vertices.length > 200);
  }
});
