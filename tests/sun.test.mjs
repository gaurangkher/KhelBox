import test from 'node:test';
import assert from 'node:assert/strict';
import {SUN_POSES,SUN_ORDER,SUN_FOLLOW_SECONDS,SUN_PACES,sunSequence,sunReference,sunAssess,sunStart,sunStep,sunManual,sunPause} from '../web/sun-engine.js';
const points=(pose,aspect=1.12,mirror=false)=>{const ref=sunReference(pose);return Array.from({length:33},(_,i)=>{if(!ref[i])return {x:0,y:0,confidence:0};let x=.5+(ref[i][0]-.5)*1.12/aspect;if(mirror)x=1-x;return{x,y:ref[i][1],confidence:1}})};
const sample=(pose,seq,at,aspect=1.12,mirror=false)=>({points:points(pose,aspect,mirror),seq,at,aspect});
test('one round uses 12 modified steps; two rounds share prayer and alternate lead-leg instruction',()=>{
 assert.equal(sunSequence(1).length,12);assert.deepEqual(sunSequence(1).map(s=>s.pose),SUN_ORDER);
 const seq=sunSequence(2);assert.equal(seq.length,23);assert.deepEqual(seq.filter(s=>s.pose==='lunge').map(s=>s.lead),['right','right','left','left']);
 assert.equal(seq[11].pose,'prayer');assert.equal(seq[12].pose,'reach');
});
test('all eight reference shapes are distinct at different aspect ratios and mirrored views',()=>{
 for(const pose of Object.keys(SUN_POSES))for(const aspect of [1.12,4/3,16/9])for(const mirror of [false,true]){
  const p=points(pose,aspect,mirror);assert.deepEqual(Object.keys(SUN_POSES).filter(key=>sunAssess(p,key,aspect).matched),[pose],pose);
 }
});
test('uncertain geometry and out of frame joints do not match; one visible chain can work',()=>{
 let p=points('plank');p[15].confidence=p[16].confidence=.1;assert.equal(sunAssess(p,'plank',1.12).visible,false);
 p=points('dog');p[27].x=p[28].x=.001;assert.equal(sunAssess(p,'dog',1.12).visible,false);
 p=points('reach');for(const i of [12,14,16,24,26,28])p[i].confidence=.1;assert.equal(sunAssess(p,'reach',1.12).matched,true);
 p=points('lunge');p[28].confidence=.1;assert.equal(sunAssess(p,'lunge',1.12).matched,false);
 assert.equal(sunAssess(points('prayer'),'prayer',NaN).visible,false);
});
test('matching requires fresh independent stable frames after instruction; duplicate polls cannot advance',()=>{
 let s=sunStart(1,false,0);
 for(let t=100;t<3500;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 assert.equal(s.index,0);
 const first=sample('prayer',99,3500);s=sunStep(s,3500,.1,first);
 for(let t=3600;t<=4800;t+=100)s=sunStep(s,t,.1,first);
 assert.equal(s.index,0);assert.equal(s.samples,0);
 for(let t=4900;t<=5900;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 assert.equal(s.index,1);assert.equal(s.results[0].kind,'detected');
});
test('stable evidence resets after occlusion, excessive gap or pause',()=>{
 let s=sunStart(1,false,0);
 for(let t=3500;t<=4000;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 assert.ok(s.samples>0);s=sunStep(s,4100,.1,null);assert.equal(s.samples,0);
 for(let t=4200;t<=4600;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 s=sunStep(s,5300,.1,sample('prayer',5300,5300));assert.equal(s.samples,1);assert.equal(s.index,0);
 s=sunPause(s,true,5400);s=sunStep(s,6000,.1,sample('prayer',6000,6000));assert.equal(s.samples,0);
 s=sunPause(s,false,6000);s=sunStep(s,6100,.1,sample('prayer',6100,6100));assert.equal(s.samples,0);
});
test('out of order shapes and lingering previous pose cannot advance expected sequence',()=>{
 let s=sunStart(1,false,0);
 for(let t=100;t<=5000;t+=100)s=sunStep(s,t,.1,sample('dog',t,t));
 assert.equal(s.index,0);
 for(let t=5100;t<=6100;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 assert.equal(s.index,1);
 for(let t=6200;t<=11000;t+=100)s=sunStep(s,t,.1,sample('prayer',t,t));
 assert.equal(s.index,1);
 for(let t=11100;t<=12100;t+=100)s=sunStep(s,t,.1,sample('reach',t,t));
 assert.equal(s.index,2);
});
test('both rounds can complete in order with all fresh synthetic pose transitions',()=>{
 let s=sunStart(2,false,0),t=0,seq=0;
 for(let index=0;index<s.steps.length;index++){
  const pose=s.steps[index].pose,start=t;
  while(s.index===index&&t-start<6500){t+=100;s=sunStep(s,t,.1,sample(pose,++seq,t,4/3,index%2===1))}
  assert.equal(s.index,index+1,pose);
 }
 assert.equal(s.done,true);assert.equal(s.results.length,23);assert.ok(s.results.every(r=>r.kind==='detected'));
});
test('timed mode never produces detected results, manual and skipped are distinguishable',()=>{
 let s=sunStart(1,true,0);
 for(let t=250;t<=SUN_FOLLOW_SECONDS*1000;t+=250)s=sunStep(s,t,.25,null);
 assert.equal(s.results[0].kind,'follow');s=sunManual(s,'manual',13000);s=sunManual(s,'skipped',14000);
 assert.deepEqual(s.results.map(r=>r.kind),['follow','manual','skipped']);
});

test('four rounds share prayer and keep alternating the lead leg',()=>{
 const seq=sunSequence(4);
 assert.equal(seq.length,45);
 assert.deepEqual(seq.filter(s=>s.pose==='lunge').map(s=>s.lead),
  ['right','right','left','left','right','right','left','left']);
 assert.equal(seq.filter(s=>s.pose==='prayer').length,5);
 assert.equal(sunSequence(3).length,12); // unsupported counts fall back to one round
});
test('follow-along pace choices change step timing, invalid pace falls back',()=>{
 for(const pace of SUN_PACES){
  let s=sunStart(1,true,0,pace.seconds);
  for(let t=250;t<=pace.seconds*1000;t+=250)s=sunStep(s,t,.25,null);
  assert.equal(s.index,1,pace.id);
  assert.equal(s.results[0].kind,'follow');
 }
 let s=sunStart(1,true,0,999);
 assert.equal(s.pace,SUN_FOLLOW_SECONDS);
});
