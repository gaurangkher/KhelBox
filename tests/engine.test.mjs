import test from 'node:test';
import assert from 'node:assert/strict';
import {calibrate, hands, createArcade} from '../web/engine.js';
import garden from '../games/star-garden.js';
import meteors from '../games/meteor-catch.js';

function arcade(random = () => .5) {
  return createArcade([{...garden, id: 'star-garden'}, {...meteors, id: 'meteor-catch'}], random);
}

function fixture(){let p=Array.from({length:33},()=>({x:0,y:0,confidence:0}));for(const [i,x,y] of [[11,.4,.4],[12,.6,.4],[15,.15,.4],[16,.85,.4]])p[i]={x,y,confidence:.99};return p}
test('calibration accepts T pose and rejects uncertain landmarks',()=>{const p=fixture();assert.ok(calibrate(p));p[15].confidence=.1;assert.equal(calibrate(p),null)});
test('calibration rejects tucked arms',()=>{const p=fixture();p[15].x=.43;p[16].x=.57;assert.equal(calibrate(p),null)});
test('hands map to normalized playfield and omit occlusions',()=>{const p=fixture(),b=calibrate(p);assert.equal(hands(p,b).length,2);p[16].confidence=0;assert.equal(hands(p,b).length,1);assert.ok(hands(p,b)[0].x>=0)});
test('hold scores once and spawns a new seed', () => {
  let value = .5;
  const game = arcade(() => value);
  const first = game.start('star-garden').shapes[0];
  value = .95;
  assert.equal(game.tick(.07, [first], 16/9).score, 0);
  const next = game.tick(.07, [first], 16/9);
  assert.equal(next.score, 10);
  assert.notDeepEqual(next.shapes[0], first);
  assert.equal(game.tick(.15, [next.shapes[0]], 16/9).score, 10);
});

test('portrait canvas collision accounts for aspect ratio', () => {
  const game = arcade();
  const pos = {x: .6, y: .5};
  game.start('star-garden');
  assert.equal(game.tick(.14, [pos], .6).score, 10);
  game.start('star-garden');
  assert.equal(game.tick(.14, [pos], 16/9).score, 0);
});

test('Meteor Catch moves multiple objects and a new round resets state', () => {
  const game = arcade();
  const initial = game.start('meteor-catch');
  const rock = initial.shapes[1];
  assert.equal(initial.remaining, 30);
  assert.ok(game.tick(.05, [], 1).shapes[1].y > rock.y);
  assert.equal(game.tick(.05, [rock], 1).score, 5);
  assert.deepEqual(game.start('meteor-catch'), initial);
  assert.equal(game.start('star-garden').remaining, 45);
});

test('round time is clamped and stops at zero', () => {
  const game = arcade();
  game.start('star-garden');
  assert.equal(game.tick(-1, [], 1).remaining, 45);
  assert.equal(game.tick(9, [], 1).remaining, 44.85);
  for (let i = 0; i < 300; i++) game.tick(.15, [], 1);
  const end = game.tick(.15, [{x: .5, y: .5}], 1);
  assert.equal(end.remaining, 0);
  assert.equal(end.playing, false);
  assert.equal(end.score, 0);
  assert.match(end.message, /0 seeds/);
});
