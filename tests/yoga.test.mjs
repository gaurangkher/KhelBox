import test from 'node:test';
import assert from 'node:assert/strict';
import {YOGA_POSES,YOGA_SESSIONS,yogaReference,yogaAssess,yogaAngle,yogaStart,yogaStep,yogaSkip} from '../web/yoga-engine.js';
function frame(pose,aspect=1.12){
 const p=Array.from({length:33},()=>({x:0,y:0,confidence:0}));
 for(const [i,[x,y]] of Object.entries(yogaReference(pose)))p[i]={x:.5+(x-.5)*1.12/aspect,y,confidence:1};
 return p;
}
test('all eight pose references match at landscape and portrait camera aspect ratios',()=>{
 for(const pose of Object.keys(YOGA_POSES))for(const aspect of [1.12,4/3,16/9,1])assert.equal(yogaAssess(frame(pose,aspect),pose,aspect).matched,true,pose+' '+aspect);
});
test('missing joints and truncated feet are not judged',()=>{
 const p=frame('mountain');p[28].confidence=.3;assert.equal(yogaAssess(p,'mountain',1.12).visible,false);
 p[28].confidence=1;p[28].y=.999;assert.equal(yogaAssess(p,'mountain',1.12).visible,false);
});
test('corrections are pose specific; warrior checks screen side not anatomical labels',()=>{
 assert.match(yogaAssess(frame('mountain'),'star',1.12).cue,/Widen/);
 assert.match(yogaAssess(frame('warriorRight'),'warriorLeft',1.12).cue,/screen left/);
 const p=frame('warriorLeft');for(const [a,b] of [[11,12],[13,14],[15,16],[23,24],[25,26],[27,28]])[p[a],p[b]]=[p[b],p[a]];
 assert.equal(yogaAssess(p,'warriorLeft',1.12).matched,true);
});
test('angle is geometry-correct and degenerate landmarks are uncertain',()=>{
 assert.equal(yogaAngle({x:1,y:0},{x:0,y:0},{x:0,y:1}),90);
 assert.ok(Number.isNaN(yogaAngle({x:0,y:0},{x:0,y:0},{x:0,y:1})));
});
const match={visible:true,matched:true},missing={visible:false,matched:false},adjust={visible:true,matched:false};
function ticks(s,n,a=match,practice=false){for(let i=0;i<n;i++)s=yogaStep(s,.25,a,practice);return s}
test('auto framing waits; tracking loss freezes hold; paused state freezes all time',()=>{
 let s=yogaStart(YOGA_SESSIONS[0]);s=ticks(s,40,missing);assert.equal(s.phase,'intro');
 s=ticks(s,3);assert.equal(s.phase,'hold');s=ticks(s,8);
 assert.equal(s.elapsed,2);const elapsed=s.elapsed,matched=s.matched;
 s=ticks(s,50,missing);assert.equal(s.elapsed,elapsed);assert.equal(s.matched,matched);
 s={...s,paused:true};assert.deepEqual(ticks(s,10),s);
});
test('misalignment never prevents transition, skips and completion preserve results',()=>{
 let s=yogaStart(YOGA_SESSIONS[0]);s=ticks(s,16);s=ticks(s,80,adjust);
 assert.equal(s.index,1);assert.equal(s.results[0].matched,0);assert.equal(s.results[0].visible,20);
 s=yogaSkip(s);assert.equal(s.results[1].skipped,true);
 s=yogaSkip(yogaSkip(s));assert.equal(s.phase,'done');assert.equal(s.results.length,4);
});
test('follow along progresses without fake form score',()=>{
 let s=yogaStart(YOGA_SESSIONS[0]);s=ticks(s,16,missing,true);assert.equal(s.phase,'hold');
 s=ticks(s,80,missing,true);assert.equal(s.index,1);assert.equal(s.results[0].visible,0);assert.equal(s.results[0].matched,0);
});

test('prayer, reach and fold cues are pose specific',()=>{
 assert.match(yogaAssess(frame('mountain'),'prayer',1.12).cue,/hands together/);
 assert.match(yogaAssess(frame('mountain'),'reach',1.12).cue,/Reach both arms upward/);
 assert.match(yogaAssess(frame('mountain'),'fold',1.12).cue,/Hinge gently/);
 // A folded shape is not judged as mountain: the torso is foreshortened.
 assert.equal(yogaAssess(frame('fold'),'mountain',1.12).visible,false);
 assert.equal(yogaAssess(frame('prayer'),'reach',1.12).matched,false);
});
test('five sessions use the wider pose set and reference real poses',()=>{
 assert.equal(YOGA_SESSIONS.length,5);
 const used=new Set(YOGA_SESSIONS.flatMap(s=>s.steps.map(([pose])=>pose)));
 assert.deepEqual([...used].sort(),Object.keys(YOGA_POSES).sort());
 for(const session of YOGA_SESSIONS)
  for(const [pose,seconds] of session.steps){
   assert.ok(YOGA_POSES[pose],pose);assert.ok(seconds>=15&&seconds<=30);
  }
});
