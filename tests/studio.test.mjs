import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCode, readProject, projectGame, studioKinds} from '../web/projects.js';
import {createArcade} from '../web/engine.js';
import {view3D} from '../web/geometry.js';
import {runtimeSource, validate} from '../scripts/build.mjs';

const item = {kind:0,x:32,y:32,size:9,move:0,points:10};
const base = {title:'Pocket Star',scene:0,speed:5,duration:30,action:0,objects:[item]};
const code = 'KB1.30.0050WW960.Pocket%20Star';
const middle = [{x:.5,y:.5,id:15}];

test('portable codes preserve settings, international titles and all object types',()=>{
  assert.equal(projectCode(base),code);
  assert.deepEqual(readProject(code),base);
  const project={...base,title:'星 ★ & Gems! 🎮',scene:2,action:3,duration:180,speed:10,
    objects:studioKinds.map((_,kind)=>({...item,kind,move:kind%4,points:kind===5?-5:25}))};
  assert.deepEqual(readProject(projectCode(project)),project);
});

test('reject malformed, executable, oversized, empty or unwinnable projects',()=>{
  for(const value of [null,'', 'alert(1)',code.replace('KB1','KB2'),code.replace('005','905'),
    code.replace('WW','00'),code.replace('960','z60'),code.replace('WW960','WW96'),code+'%ff',
    code+'z'.repeat(500),code.replace('005','000')]) assert.throws(()=>readProject(value));
  for(const change of [{title:''},{objects:[]},{objects:[{...item,points:-5}]},
    {objects:Array(17).fill(item)},{speed:1.5},{action:4},{duration:0}]) {
    assert.throws(()=>projectCode({...base,...change}));
  }
});

test('can add, play, update and remove a Studio game without replacing a built-in game',()=>{
  const arcade=createArcade([projectGame('studio-builtin',code)],()=>.5);
  assert.throws(()=>arcade.addProject('studio-builtin',code));
  assert.throws(()=>arcade.addProject('studio-test','broken'));
  assert.equal(arcade.catalog.length,1);
  arcade.addProject('studio-test',code);
  arcade.start('studio-test',2);
  const frame=arcade.tick(.05,[],.9,middle);
  assert.equal(frame.score,0);
  assert.equal(frame.second.score,10);
  assert.equal(arcade.tick(.1,[],.9,middle).second.score,10);
  arcade.addProject('studio-test',projectCode({...base,title:'New',duration:60}));
  assert.equal(arcade.catalog.length,2);
  assert.equal(arcade.catalog[1].title,'New');
  assert.equal(arcade.start('studio-test').remaining,60);
  assert.ok(arcade.removeProject('studio-test'));
  assert.equal(arcade.removeProject('studio-builtin'),false);
  assert.throws(()=>arcade.start('studio-test'));
});

test('touch, swipe, reach and pinch games keep their intended camera and pointer controls',()=>{
  for(let action=0;action<4;action++) {
    const game=projectGame('studio-test',projectCode({...base,action}));
    const a=createArcade([game]);
    a.start(game.id);
    if(action===1) {
      a.tick(.01,[{x:.1,y:.5}],1);
      assert.equal(a.tick(.01,[{x:.9,y:.5}],1).score,10);
    } else assert.equal(a.tick(.01,middle,1).score,10);
    if(action<2) continue;
    const state={...game.create(),score:0};
    const wrist={x:.5,y:.5,z:0};
    const hand={id:15,joints:[],pinching:false};
    const pose={joints:Object.assign([],{15:wrist}),depth:true,hands:[hand]};
    const frame={dt:.01,pose,aspect:1,hits:()=>true};
    game.update(state,frame);
    assert.equal(state.score,0);
    if(action===3) {
      game.update(state,{...frame,pose:{...pose,hands:[]}});
      assert.equal(state.score,0,'losing finger tracking must not count as a pinch');
    }
    if(action===2) wrist.z=-.6;
    else hand.pinching=true;
    game.update(state,frame);
    assert.equal(state.score,10);
  }
});

test('all worlds, movement types, 3D pieces and negative hazards render with portable shapes',()=>{
  for(let scene=0;scene<3;scene++){
    const data=projectCode({...base,scene,objects:studioKinds.map((_,kind)=>({
      ...item,kind,move:kind%4,x:kind===5?32:8,points:kind===5?-10:10
    }))});
    const game=projectGame('studio-test',data);
    const state=game.create();
    assert.ok(game.draw(state,view3D(1)).some(s=>s.type==='mesh' && s.radius));
    const a=createArcade([game]);
    a.start(game.id);
    assert.equal(a.tick(.02,middle,1.5).score,-10);
    validate(runtimeSource()+'\nvar arcade=createArcade([projectGame("studio-test",'+JSON.stringify(data)+')]);');
  }
});
