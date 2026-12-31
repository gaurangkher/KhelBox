import test from 'node:test';
import assert from 'node:assert/strict';
import game from '../games/tempo-circuit.js';
import {createArcade} from '../web/engine.js';

function pose(x=.5,move='stand'){
  const p=Array(33).fill(null);
  for(const i of [0,1]){
    const dir=i?1:-1;
    const point=(n,dx,y)=>p[n+i]={x:x+dx*dir,y,confidence:1};
    const squat=move.startsWith('squat'),lift=move==='knee'+i;
    point(11,.05,squat?.42:.23);
    point(23,.04,squat?.67:.48);
    point(25,move==='squat-in'?.02:.063,lift?.50:.70);
    point(27,.07,lift?.71:.92);
    if(move==='out'){
      point(13,.10,.23);point(15,.17,.23);
    }else if(move==='up'||(move==='uneven'&&i===0)){
      point(13,.07,.14);point(15,.08,.04);
    }else{
      point(13,.06,.35);point(15,.07,.47);
    }
  }
  return p;
}
function session(course,duo=false){
  const a=createArcade([{...game,id:'tempo-circuit'}]);
  a.tracker.observe(pose(.26,'out'),duo?pose(.74,'out'):[],true);
  const start=a.start('tempo-circuit',duo?2:1,{course,rounds:1});
  function tick(move,other='stand',frames=1){
    let f;
    for(let i=0;i<frames;i++){
      a.tracker.observe(move?pose(.26,move):[],duo&&other?pose(.74,other):[]);
      f=a.tick(.1,[],.9);
    }
    return f;
  }
  tick('stand','stand',63);
  return {a,tick,start};
}
const has=(f,pattern)=>f.shapes.some(s=>pattern.test(s.text||''));
test('two calibrated players get independent cues, rep counts and a shared result',()=>{
  const {tick,start}=session(3,true);
  assert.equal(start.remaining,96);
  const f=tick('up','uneven');
  assert.ok(has(f.second,/together/));
  assert.ok(has(f,/Lower both/));
  assert.equal(tick('stand').score,1);
  tick(null,'up');
  const next=tick(null);
  assert.equal(next.second.score,1);
  assert.equal(next.score,1);
  assert.ok(has(next,/Show shoulders/));
  const result=tick('stand','stand',900);
  assert.equal(result.playing,false);
  assert.match(result.message,/Team total · 2 reps/);
});
test('squats require return to standing, knee alignment and uninterrupted tracking',()=>{
  const {tick,a}=session(2);
  assert.ok(has(tick('squat-in'),/aligned/));
  assert.equal(tick('stand').score,0);
  tick('squat');tick(null);
  assert.equal(tick('stand').score,0);
  tick('squat');a.clearInput();
  assert.equal(tick('stand').score,0);
  assert.equal(tick('squat','stand',8).score,0);
  assert.equal(tick('stand','stand',10).score,1);
});
test('knee drives alternate and arm reaches require both arms',()=>{
  const {tick}=session(0);
  tick('knee0');
  assert.equal(tick('stand').score,1);
  assert.ok(has(tick('knee0'),/Alternate/));
  assert.equal(tick('stand').score,1);
  tick('knee1');
  assert.equal(tick('stand').score,2);
  const side=session(1);
  side.tick('out');
  assert.equal(side.tick('stand').score,1);
});
test('recovery blocks scoring, switches exercises and guided play never awards reps',()=>{
  const {tick}=session(1);
  assert.ok(has(tick('out','stand',202),/RECOVER/));
  assert.equal(tick('stand').score,0);
  assert.ok(has(tick('stand','stand',250),/Knee drives/));
  const settings=game.configure({course:3,rounds:2,guided:true});
  assert.equal(settings.duration,186);
  const s=game.create(null,settings);
  for(const move of ['stand','up','stand'])game.update(s,{remaining:175,dt:.1,pose:{joints:pose(.5,move)}});
  assert.equal(s.score,0);
  assert.match(game.finish(s),/Guided/);
});

test('milestone celebration yields to form warnings and recovery cues',()=>{
  const {tick}=session(3);
  let frame;
  for(let i=0;i<5;i++){
    tick('up');
    frame=tick('stand');
  }
  assert.ok(has(frame,/Five stars/));
  const fault=tick('uneven');
  assert.ok(has(fault,/Move both hands/));
  assert.ok(!has(fault,/Five stars/));
  const rest=tick('stand','stand',245);
  assert.ok(rest.shapes[0].recovery);
  assert.ok(has(rest,/Catch your breath/));
});

test('animated coach demonstrates each move with changing, finite geometry',()=>{
  for(const course of [0,1,2,3]){
    const settings=game.configure({course,rounds:1,guided:true});
    const s=game.create(null,settings);
    const draw=t=>{
      game.update(s,{dt:.25,remaining:settings.duration-t});
      return game.draw(s,{aspect:.8}).find(x=>x.type==='mesh').faces;
    };
    const before=draw(7),after=draw(7.25);
    assert.ok(before.length>30 && before.flat().every(Number.isFinite));
    assert.notDeepEqual(before,after);
  }
});

test('coach announces exercises, recovery, motivation and the finish once for both lanes',()=>{
  const {start,tick}=session(3,true);
  assert.match(start.voice,/Overhead reaches.*Player one.*Player two/);
  const calls=[start.voice];
  for(let i=0;i<920;i++){
    const f=tick('stand','stand');
    if(f.voice)calls.push(f.voice);
  }
  assert.equal(calls.filter(t=>t.includes('Time to recover')).length,1);
  assert.equal(calls.filter(t=>t.startsWith('Side reaches.')).length,1);
  assert.ok(calls.some(t=>t.includes('Halfway')));
  assert.equal(calls.filter(t=>t.includes('Circuit complete')).length,1);
});
test('voice alternates persistent corrections and drops stale or brief errors',()=>{
  const {tick}=session(3,true);
  const calls=[];
  function hold(a,b,n){
    for(let i=0;i<n;i++){
      const f=tick(a,b);
      if(f.voice)calls.push(f.voice);
    }
  }
  hold('stand','stand',25);
  hold('uneven','stand',2);
  hold('stand','stand',8);
  assert.deepEqual(calls,[]);
  hold('uneven','uneven',50);
  assert.deepEqual(calls,['Player one, Move both hands together.','Player two, Move both hands together.']);
  hold('stand','stand',35);
  assert.equal(calls.filter(t=>t.includes("Player")).length,2);
});
test('solo guidance uses no player number, gives specific feedback and celebrates five reps',()=>{
  const {tick}=session(2);
  tick('stand','stand',30);
  const lines=[];
  const record=m=>{const f=tick(m);if(f.voice)lines.push(f.voice)};
  for(let i=0;i<6;i++)record('squat-in');
  tick('stand','stand',30);
  for(let i=0;i<5;i++){record('squat');record('stand')}
  assert.match(lines[0],/^Keep knees aligned/);
  assert.match(lines[1],/^5 reps/);
});

test('the user side is a fixed camera panel, with or without a pose', () => {
  const {tick} = session(0);
  const withPose = tick('stand');
  const panel = withPose.shapes.find(s => s.type === 'camera');
  assert.ok(panel, 'camera panel drawn');
  assert.ok(panel.joints.some(Boolean), 'skeleton joints carried for landmark-only receivers');
  const withoutPose = tick(null);
  const stillThere = withoutPose.shapes.find(s => s.type === 'camera');
  assert.ok(stillThere, 'panel stays put when tracking drops');
  assert.equal(stillThere.x, panel.x);
});
