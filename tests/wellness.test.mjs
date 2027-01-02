import test from 'node:test';
import assert from 'node:assert/strict';
import {yogaReference} from '../web/yoga-engine.js';
import {
 MOBILITY_MOVEMENTS,MOBILITY_SESSIONS,BALANCE_MOVEMENTS,BALANCE_SESSIONS,
 BREATHING_PATTERNS,BREATHING_LENGTHS,wellnessFrame,wellnessStart,wellnessStep,
 wellnessSkip,breathingStart,breathingStep,breathingLevel
} from '../web/wellness-engine.js';

// Synthetic front-view frames derived from the yoga mountain reference.
function frame(mutate,aspect=1.12){
 const p=Array.from({length:33},()=>({x:0,y:0,confidence:0}));
 for(const [i,[x,y]] of Object.entries(yogaReference('mountain')))
  p[i]={x:.5+(x-.5)*1.12/aspect,y,confidence:1};
 if(mutate)mutate(p);
 return p;
}
const set=(p,i,x,y)=>{p[i]={x,y,confidence:1}};

test('mobility and balance sessions reference real movements with guides',()=>{
 for(const [movements,sessions] of [[MOBILITY_MOVEMENTS,MOBILITY_SESSIONS],
  [BALANCE_MOVEMENTS,BALANCE_SESSIONS]]){
  assert.ok(sessions.length>=2);
  for(const session of sessions){
   assert.ok(session.steps.length>=5,session.id);
   for(const [id,target] of session.steps){
    assert.ok(movements[id],id);
    assert.ok(target>0);
    assert.ok(movements[id].guide.pose,id+' guide');
    assert.ok(movements[id].cue.length>20,id+' cue');
   }
  }
 }
 // Every movement is used by at least one session.
 const used=new Set([...MOBILITY_SESSIONS,...BALANCE_SESSIONS]
  .flatMap(s=>s.steps.map(([id])=>id)));
 for(const id of [...Object.keys(MOBILITY_MOVEMENTS),...Object.keys(BALANCE_MOVEMENTS)])
  assert.ok(used.has(id),id+' used');
});

test('side bends match only toward the named screen side',()=>{
 const bendLeft=p=>{set(p,11,.52,.24);set(p,12,.38,.28);set(p,0,.45,.15)};
 assert.equal(MOBILITY_MOVEMENTS.sideBendLeft.assess(frame(bendLeft),1.12).matched,true);
 assert.equal(MOBILITY_MOVEMENTS.sideBendRight.assess(frame(bendLeft),1.12).matched,false);
 assert.equal(MOBILITY_MOVEMENTS.sideBendLeft.assess(frame(),1.12).matched,false);
 const bendRight=p=>{set(p,11,.62,.28);set(p,12,.48,.24);set(p,0,.55,.15)};
 assert.equal(MOBILITY_MOVEMENTS.sideBendRight.assess(frame(bendRight),1.12).matched,true);
});

test('tree and single-leg stands are wobble-tolerant and side-aware',()=>{
 const treeLeft=p=>{set(p,28,.50,.68);set(p,26,.40,.66)};
 assert.equal(BALANCE_MOVEMENTS.treeLeft.assess(frame(treeLeft),1.12).matched,true);
 assert.equal(BALANCE_MOVEMENTS.treeRight.assess(frame(treeLeft),1.12).matched,false);
 assert.equal(BALANCE_MOVEMENTS.treeLeft.assess(frame(),1.12).matched,false);
 // Swaying shoulders still count: balance practice never punishes wobble.
 const sway=p=>{treeLeft(p);set(p,11,.60,.26);set(p,12,.46,.24)};
 assert.equal(BALANCE_MOVEMENTS.treeLeft.assess(frame(sway),1.12).matched,true);
 const lift=p=>set(p,28,.44,.80);
 assert.equal(BALANCE_MOVEMENTS.singleLegLeft.assess(frame(lift),1.12).matched,true);
 assert.equal(BALANCE_MOVEMENTS.singleLegLeft.assess(frame(),1.12).matched,false);
 assert.match(BALANCE_MOVEMENTS.treeLeft.assess(frame(),1.12).cue,/kickstand|chair|wall/);
});

test('heel-to-toe needs a narrow stance; framing loss is not judged',()=>{
 const narrow=p=>{set(p,27,.515,.92);set(p,28,.485,.90)};
 assert.equal(BALANCE_MOVEMENTS.heelToToe.assess(frame(narrow),1.12).matched,true);
 assert.equal(BALANCE_MOVEMENTS.heelToToe.assess(frame(),1.12).matched,false);
 const missing=frame(p=>{p[27].confidence=.2});
 assert.equal(BALANCE_MOVEMENTS.heelToToe.assess(missing,1.12).visible,false);
 assert.equal(wellnessFrame(null,1.12),null);
});

test('marching and weight shifts report home, active and side',()=>{
 const march=p=>set(p,25,.55,.58);
 const m=MOBILITY_MOVEMENTS.marching.assess(frame(march),1.12);
 assert.equal(m.active,true);assert.equal(m.side,'left');
 assert.equal(MOBILITY_MOVEMENTS.marching.assess(frame(),1.12).home,true);
 const shift=p=>{for(const i of [11,12,23,24])p[i]={...p[i],x:p[i].x-.09}};
 const w=BALANCE_MOVEMENTS.weightShifts.assess(frame(shift),1.12);
 assert.equal(w.active,true);assert.equal(w.side,'left');
 assert.equal(BALANCE_MOVEMENTS.weightShifts.assess(frame(),1.12).home,true);
});

test('calf raises calibrate a personal ankle baseline during the intro',()=>{
 let s=wellnessStart({steps:[['calfRaises',2]]},MOBILITY_MOVEMENTS);
 const flat=MOBILITY_MOVEMENTS.calfRaises.assess(frame(),1.12);
 const raised=MOBILITY_MOVEMENTS.calfRaises.assess(
  frame(p=>{set(p,27,.56,.888);set(p,28,.44,.888)}),1.12);
 assert.ok(raised.metric<flat.metric-.016);
 for(let i=0;i<50;i++)s=wellnessStep(s,.1,flat);
 assert.equal(s.phase,'active');
 for(let rep=0;rep<2;rep++){
  for(let i=0;i<3;i++)s=wellnessStep(s,.1,raised);
  for(let i=0;i<3;i++)s=wellnessStep(s,.1,flat);
 }
 assert.equal(s.phase,'done');
 assert.equal(s.results[0].reps,2);
});

test('repetition counting enforces alternation and never double-counts',()=>{
 let s=wellnessStart({steps:[['marching',3]]},MOBILITY_MOVEMENTS);
 const home={visible:true,home:true,active:false,side:'left'};
 const active=side=>({visible:true,home:false,active:true,side});
 for(let i=0;i<50;i++)s=wellnessStep(s,.1,home);
 for(const side of ['left','left','right','left']){
  for(let i=0;i<4;i++)s=wellnessStep(s,.1,active(side));
  for(let i=0;i<4;i++)s=wellnessStep(s,.1,home);
 }
 assert.equal(s.phase,'done');
 assert.equal(s.results[0].reps,3);
});

test('holds wait for framing, freeze on tracking loss, and skip cleanly',()=>{
 let s=wellnessStart(MOBILITY_SESSIONS[1],MOBILITY_MOVEMENTS);
 const missing={visible:false,matched:false};
 const matched={visible:true,matched:true};
 for(let i=0;i<60;i++)s=wellnessStep(s,.25,missing);
 assert.equal(s.phase,'intro');
 for(let i=0;i<20;i++)s=wellnessStep(s,.25,matched);
 assert.equal(s.phase,'active');
 const elapsed=s.elapsed;
 for(let i=0;i<20;i++)s=wellnessStep(s,.25,missing);
 assert.equal(s.elapsed,elapsed);
 s=wellnessSkip(s);
 assert.equal(s.index,1);assert.equal(s.results[0].skipped,true);
 const paused={...s,paused:true};
 assert.deepEqual(wellnessStep(paused,.25,matched),paused);
});

test('follow-along progresses holds and reps without a form score',()=>{
 let s=wellnessStart(MOBILITY_SESSIONS[1],MOBILITY_MOVEMENTS);
 for(let i=0;i<400&&s.phase!=='done';i++)s=wellnessStep(s,.25,null,true);
 assert.equal(s.phase,'done');
 assert.equal(s.results.length,MOBILITY_SESSIONS[1].steps.length);
 assert.ok(s.results.every(r=>r.visible===0&&r.matched===0));
 assert.equal(s.results.at(-1).reps,8);
});

test('breathing patterns pace phases, levels and completion',()=>{
 for(const pattern of BREATHING_PATTERNS){
  let s=breathingStart(pattern,1,true);
  const cycle=pattern.phases.reduce((n,[,seconds])=>n+seconds,0);
  for(let t=0;t<cycle;t+=.25)s=breathingStep(s,.25);
  assert.equal(s.cycles,1,pattern.id);
  assert.equal(s.phaseIndex,0,pattern.id);
 }
 let box=breathingStart(BREATHING_PATTERNS.find(p=>p.id==='box'),1,true);
 for(let t=0;t<2;t+=.25)box=breathingStep(box,.25);
 assert.ok(breathingLevel(box)>.4&&breathingLevel(box)<.65);
 for(let t=0;t<4;t+=.25)box=breathingStep(box,.25);
 assert.equal(breathingLevel(box),1); // pause after inhale stays full
 let done=breathingStart(BREATHING_PATTERNS[0],BREATHING_LENGTHS[0],true);
 for(let t=0;t<70;t+=.25)done=breathingStep(done,.25);
 assert.equal(done.done,true);
 const paused={...done,paused:true,done:false};
 assert.deepEqual(breathingStep(paused,.25),paused);
});

test('breathing holds are optional and become normal breathing',()=>{
 const relax=BREATHING_PATTERNS.find(p=>p.id==='relax');
 const withHolds=breathingStart(relax,3,true);
 assert.deepEqual(withHolds.phases.map(p=>p[2]),['in','hold','out']);
 const without=breathingStart(relax,3,false);
 assert.deepEqual(without.phases.map(p=>p[2]),['in','rest','out']);
 assert.equal(without.phases[1][0],'Breathe normally');
 // Same total cycle length either way.
 assert.equal(withHolds.phases.reduce((n,p)=>n+p[1],0),
  without.phases.reduce((n,p)=>n+p[1],0));
});
