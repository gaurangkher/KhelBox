import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importModel} from '../web/models.js';
import {projectCode,projectGame,readProject,maxProjectLength} from '../web/projects.js';
import {world3D} from '../web/world.js';
import {stage3D} from '../web/stage3d.js';
import {createArcade} from '../web/engine.js';
import {view3D} from '../web/geometry.js';

const [valley]=world3D.templates;
const asset=readFileSync(new URL('../examples/Beacon.obj',import.meta.url),'utf8');
const bytes=s=>new TextEncoder().encode(s).buffer;
const beacon=importModel('Beacon.obj',bytes(asset),0xff9e54);
const example=readFileSync(new URL('../examples/beacon-trail.kbox',import.meta.url),'utf8');
const drive=(a,walk,turn=0,strafe=0)=>a.tick(.1,[],1.6,[],[],{walk,turn,strafe});
function arcade(p) {
  const a=createArcade([]);
  a.addProject('studio-test',projectCode(p));
  a.start('studio-test');
  return a;
}

test('OBJ handles polygons, relative indices, colors and self-contained KB3 transfers',()=>{
  const m=importModel('My roof.obj',bytes('v 1 1 0\nv 1 2 0\nv 2 2 0\nv 2 1 0\nf -4/1 -3/2 -2/3 -1/4'),0x57aa93);
  assert.equal(m.faces.length,2);
  assert.equal(m.faces[0][0],0x57aa93);
  assert.ok(m.vertices.flat().every(n=>Math.abs(n)<=1));
  const world=readProject(example);
  assert.deepEqual(world.models,[beacon]);
  assert.equal(projectCode(world),example);
  assert.equal(world.objects.filter(o=>o.kind===6).length,4);
  const a=arcade(world);
  let frame;
  for(let i=0;i<10;i++) frame=drive(a,1);
  assert.equal(frame.score,10);
  assert.ok(frame.shapes.some(s=>s.text==='1 / 4 found'));
});

function glb(edit=()=>{}) {
  const data=Buffer.alloc(56);
  for(const [i,v] of [[0,0,0],[1,0,0],[0,1,0]].entries()) v.forEach((n,j)=>data.writeFloatLE(n,i*16+j*4));
  [0,1,2].forEach((n,i)=>data.writeUInt16LE(n,48+i*2));
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{children:[1],scale:[2,1,1]},{mesh:0,translation:[1,2,3]}],
    buffers:[{byteLength:56}],bufferViews:[{buffer:0,byteLength:48,byteStride:16},{buffer:0,byteLength:6,byteOffset:48}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[1,0,0,1]}}]};
  edit(doc,data);
  const json=JSON.stringify(doc);
  const raw=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const b=Buffer.alloc(28+raw.length+data.length);
  [0x46546c67,2,b.byteLength,raw.length,0x4e4f534a].forEach((n,i)=>b.writeUInt32LE(n,i*4));
  raw.copy(b,20);b.writeUInt32LE(data.length,20+raw.length);b.writeUInt32LE(0x004e4942,24+raw.length);data.copy(b,28+raw.length);
  return b.buffer;
}
test('static GLB reads strided positions, material color, transforms and index buffers',()=>{
  const m=importModel('Triangle.GLB',glb());
  assert.deepEqual(m.faces,[[0xff0000,0,1,2]]);
  assert.ok(Math.abs(m.vertices[0][0])>1.9*Math.abs(m.vertices[0][1]));
  const view=view3D(1.5);
  const pose={kind:6,x:.5,y:.5,radius:.1};
  assert.equal(stage3D.mesh(view,pose,[m]).faces.length,1);
  assert.equal(stage3D.mesh(view,{...pose,yaw:Math.PI},[m]).faces.length,1);
});

test('invalid geometry, external buffers, unsupported compression and oversized imports fail',()=>{
  for(const data of ['','v 0 0 0\nf 1 2 3','v NaN 1 2\n'+asset,'v 1 1 1\n'.repeat(1537)+asset])
    assert.throws(()=>importModel('x.obj',bytes(data)));
  assert.throws(()=>importModel('x.obj',new ArrayBuffer(2097153)));
  assert.throws(()=>importModel('x.txt',bytes(asset)));
  for(const change of [d=>d.nodes[0].children=[0],d=>d.buffers[0].uri='file.bin',
    d=>d.extensionsRequired=['KHR_draco_mesh_compression'],d=>d.accessors[1].count=12,
    d=>d.bufferViews[0].byteOffset=-1,(_,v)=>v.writeUInt16LE(99,48),(_,v)=>v.writeFloatLE(Infinity,4)])
    assert.throws(()=>importModel('x.glb',glb(change)));
  for(const data of ['KB3.%ff',example.slice(0,-6),'KB3.'+'x'.repeat(maxProjectLength)]) assert.throws(()=>readProject(data));
  const p=readProject(example);
  for(const models of [[],[beacon,beacon,beacon,beacon,beacon],[{...beacon,faces:[[1,2,3,99]]}]])
    assert.throws(()=>projectCode({...p,models}));
});

test('custom models work as fixed-camera targets and survive roundtrips',()=>{
  const p=stage3D.templates[0];
  const code=projectCode({...p,models:[beacon],objects:[{...p.objects[0],kind:6,move:0,x:32,y:32}]});
  const loaded=readProject(code);
  assert.equal(projectCode(loaded),code);
  const a=arcade(loaded);
  const shot=x=>a.tick(.02,[{x,y:.5}],1.5);
  assert.ok(shot(.2).shapes.some(s=>s.type==='mesh'&&s.radius&&s.faces.length===beacon.faces.length));
  assert.equal(shot(.8).score,10);
  assert.equal(shot(.2).score,10);
});

test('walking, turning, strafing, camera navigation and collisions are independent',()=>{
  const target={...valley.objects[0],y:9};
  const wall={...valley.objects[4],x:32,y:40};
  const data={...valley,objects:[wall,target]};
  const game=projectGame('test',projectCode(data));
  const s=game.create(),view=view3D(1.6);
  const tick=(drive,pose)=>game.update(s,{dt:.1,drive,pose,view});
  for(let i=0;i<30;i++) tick({walk:1});
  assert.ok(s.z>13&&s.z<15);
  for(let i=0;i<8;i++)tick({strafe:1});
  assert.ok(s.x>19);
  const z=s.z;
  for(let i=0;i<4;i++)tick({walk:1});
  assert.ok(s.z<z);
  const joints=[];joints[11]={x:.51,y:.43};joints[12]={x:.72,y:.43};joints[15]={x:.4,y:.1};
  tick({},{joints});
  assert.ok(s.yaw>0);
  const before=s.z;
  joints[11].y=joints[12].y=.6;
  tick({},{joints});
  assert.ok(s.z>before);
  assert.throws(()=>projectCode({...data,roam:{x:32,y:40,angle:0}}));
  assert.throws(()=>projectCode({...data,objects:[wall]}));
  assert.throws(()=>projectCode({...data,objects:[wall,{...target,y:40}]}));
  assert.throws(()=>projectCode({...data,objects:Array(33).fill(target)}));
});

test('scenery is passable, hazards count once and collecting the last treasure completes a world',()=>{
  const [t]=valley.objects;
  const a=arcade({...valley,objects:[{...t,y:49,points:-5},{...t,y:44,role:2},t]});
  let frame;
  for(let i=0;i<4;i++)frame=drive(a,1);
  assert.equal(frame.score,-5);
  assert.equal(drive(a,0).score,-5);
  for(let i=0;i<7;i++)frame=drive(a,1);
  assert.equal(frame.score,5);
  assert.equal(frame.playing,false);
  assert.match(frame.message,/All treasures/);
});
