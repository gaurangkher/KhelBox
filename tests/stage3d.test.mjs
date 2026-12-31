import test from 'node:test';
import assert from 'node:assert/strict';
import {stage3D} from '../web/stage3d.js';
import {projectCode,readProject,projectGame} from '../web/projects.js';
import {createArcade} from '../web/engine.js';
import {view3D} from '../web/geometry.js';
import {runtimeSource,validate} from '../scripts/build.mjs';

const [orchard,crystal,beats]=stage3D.templates;
const center={...orchard.objects[0],x:32,y:32,depth:5,move:0};
const setup=(data,players=1)=>{
  const a=createArcade([]);
  a.addProject('studio-motion',projectCode(data));
  a.start('studio-motion',players);
  return a;
};
const meshes=frame=>frame.shapes.filter(s=>(s.type==='mesh' || s.type==='fruit') && s.radius>0);

test('KB2 carries 3D rules to every runtime and rejects malformed scenes',()=>{
  for(const p of [orchard,crystal,beats]) {
    const code=projectCode(p);
    assert.match(code,/^KB2\./);
    assert.deepEqual(readProject(code),p);
    validate(runtimeSource()+'\nvar arcade=createArcade([projectGame("scene",'+JSON.stringify(code)+')]);');
    assert.throws(()=>readProject(code.replace('KB2','KB1')));
    assert.throws(()=>readProject(code.replace(/\.(\w+)\.(?=[A-Z])/,'..')));
  }
  for(const changes of [{gravity:0},{combo:3},{action:6},{objects:Array(11).fill(center)},
    ...[{depth:-1},{spin:11},{rule:7},{move:5}].map(delta=>({objects:[{...center,...delta}]}))]) {
    assert.throws(()=>projectCode({...orchard,...changes}));
  }
});

test('all six solids split into two lit meshes, with separate multiplayer scores',()=>{
  for(let kind=0;kind<6;kind++) {
    const a=setup({...orchard,objects:[{...center,kind}]},2);
    const start=a.tick(.02,[],.9,[{x:.1,y:.5}]);
    assert.equal(meshes(start.second).length,1);
    const cut=a.tick(.02,[],.9,[{x:.9,y:.5}]);
    assert.equal(cut.score,0);
    assert.equal(cut.second.score,10);
    assert.equal(meshes(cut.second).length,2);
    for(const m of meshes(cut.second)) assert.ok(m.type==='fruit' ? Number.isFinite(m.radius) : m.faces.length>0 && m.faces.flat().every(Number.isFinite));
    assert.equal(a.tick(.02,[],.9,[{x:.1,y:.5}]).second.score,10);
  }
});

test('gravity controls the arc, depth changes projection, and spinning models stay finite',()=>{
  const view=view3D(1.75);
  const at=(o,t=0,p=orchard)=>stage3D.flight(p,{...center,...o},0,t);
  assert.ok(at({move:1},.32,{...orchard,gravity:10}).y>at({move:1},.32).y);
  assert.ok(view.project(at({depth:1})).radius>view.project(at({depth:9})).radius);
  assert.notEqual(at({spin:5},1).yaw,at({spin:0},1).yaw);
  for(let move=0;move<5;move++) for(const depth of [0,10]) for(let i=0;i<50;i++){
    const o=at({move,depth,x:14,y:8},i*.13);
    const shape=stage3D.mesh(view,o); assert.ok(o.z> -1.4 && (shape.type==='fruit' ? Number.isFinite(shape.radius) : shape.faces.flat().every(Number.isFinite)));
  }
});

function calibrated(a) {
  const points=Array(33).fill(null);
  const joint=(x,y,wx=0,wz=0)=>({x,y,wx,wy:0,wz,confidence:1});
  const shoulders=(x,y)=>{points[11]=joint(x-.08,y,-.2);points[12]=joint(x+.08,y,.2)};
  shoulders(.5,.4);
  points[15]=joint(.2,.4);points[16]=joint(.8,.4);
  a.tracker.observe(points,[],true);
  points[15]=points[16]=null;
  let ms=0;
  const observe=(hands=[])=>a.tracker.observe(points,[],false,hands,4/3,ms+=33).lanes[0];
  return {points,joint,shoulders,observe};
}

test('out-and-back palm swipes on both sides score a combo between display frames',()=>{
  const a=setup({...orchard,objects:[{...center,x:16},{...center,x:48}]});
  const {points,joint,observe}=calibrated(a);
  let input;
  for(const delta of [-.13,.13,-.13]) {
    const hands=[0,1].map(i=>{
      const x=.5+(i?1:-1)*(.25-delta)*.6*1.14;
      const wrist=points[i+15]=joint(x,.4+(.7*1.06-.48)*.6);
      const digits=Array.from({length:21},()=>({...wrist}));
      for(const j of [5,9,13,17]) digits[j].y-=.4*1.06*.6;
      return digits;
    });
    input=observe(hands);
  }
  const frame=a.tick(.02,input,1.6);
  assert.equal(frame.score,25);
  assert.equal(meshes(frame).length,4);
  assert.ok(frame.shapes.some(s=>s.text==='2×  +15'));
});

test('body cues work without wrists and require returning to neutral to repeat',()=>{
  const a=setup(beats);
  assert.ok(a.catalog[0].bodyTracking);
  const {shoulders,observe}=calibrated(a);
  const step=(x=.5,y=.4)=>{
    shoulders(x,y);
    return a.tick(.1,observe(),1.6).score;
  };
  assert.equal(step(),0);
  assert.equal(step(.4),10);
  for(let j=0;j<12;j++) assert.equal(step(.4),10);
  step();assert.equal(step(.6),20);
  step();assert.equal(step(.5,.51),30);
  for(let j=0;j<12;j++) assert.equal(step(.5,.51),30);
  step();assert.equal(step(.5,.51),40);
});

test('per-object reach and pinch reject incidental contact, hazards reset the chain',()=>{
  for(const rule of [2,3]) {
    const game=projectGame('studio-motion',projectCode({...orchard,objects:[{...center,rule}]}));
    const state={...game.create(),score:0};
    const wrist={x:.5,y:.5,z:0};
    const hand={id:15,palm:wrist,joints:[],pinching:false};
    const pose={joints:Object.assign([],{15:wrist}),depth:true,hands:[hand]};
    const frame={dt:.02,view:view3D(1.5),pose,aspect:1.5,points:[wrist],swipes:[],palmSwipes:[]};
    game.update(state,frame);
    assert.equal(state.score,0);
    if(rule===2) wrist.z=-.7;
    else hand.pinching=true;
    game.update(state,frame);
    assert.equal(state.score,10);
  }
  const a=setup({...orchard,action:0,objects:[center,{...center,points:-5},center]});
  assert.equal(a.tick(.01,[{x:.5,y:.5}],1).score,15);
});
