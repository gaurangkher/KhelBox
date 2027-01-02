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
    point(29,.065,lift?.74:.95);
    point(31,.09,lift?.76:.95);
    if(move==='calf-up'||(move==='calf-one'&&i===0)){
      point(27,.07,.85);point(29,.065,.87);
    }
    if(move==='calf-bent')point(25,.09,.58);
    if(move==='together'||move.startsWith('step')){
      const out=move==='step'+i;
      point(25,out?.11:.035,.70);
      point(27,out?.16:.025,.92);
      point(29,out?.155:.022,.95);
      point(31,out?.18:.045,.95);
    }
    if(move.startsWith('bend')){
      const dir=move==='bend0'?-1:1;
      p[11+i]={x:x+dir*.045+(i?.05:-.05),
        y:.23+((i===0)===(dir<0)?.018:-.018),confidence:1};
    }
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
  for(const course of game.courses.keys()){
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

test('calf raises count on heel lift and return, and ask for both heels and long knees',()=>{
  const {tick,start}=session(5);
  assert.match(start.voice,/Calf raises/);
  assert.ok(has(tick('calf-up'),/Lower your heels/));
  assert.equal(tick('stand').score,1);
  assert.ok(has(tick('calf-one'),/both heels together/));
  assert.equal(tick('stand').score,1);
  assert.ok(has(tick('calf-bent'),/knees long/));
  tick('calf-up');
  assert.equal(tick('stand').score,2);
});

test('side bends count each side once and require alternating sides',()=>{
  const {tick,start}=session(4);
  assert.match(start.voice,/Side bends/);
  tick('bend0');
  assert.equal(tick('stand').score,1);
  assert.ok(has(tick('bend0'),/Alternate sides/));
  assert.equal(tick('stand').score,1);
  tick('bend1');
  assert.equal(tick('stand').score,2);
});

test('side steps count wide-and-together and require alternating lead feet',()=>{
  const {tick}=session(4);
  // Two 45s intervals (side bends, calf raises) precede side steps.
  assert.equal(tick('together','stand',900).score,0);
  tick('step0');
  assert.equal(tick('together').score,1);
  assert.ok(has(tick('step0'),/Alternate your lead foot/));
  assert.equal(tick('together').score,1);
  tick('step1');
  assert.equal(tick('together').score,2);
});

test('new courses append without changing the originals and counts cover every move',()=>{
  assert.equal(game.courses.length,6);
  assert.deepEqual(game.courses.slice(0,4).map(c=>[c.name,c.order]),[
    ['Full-body HIIT',[0,1,2,3]],['Low impact',[3,0,2]],
    ['Leg endurance',[1,0]],['Arms only',[2,3]]]);
  assert.deepEqual(game.courses.slice(4).map(c=>c.name),['Gentle mobility','Steady strength']);
  const s=game.create(null,game.configure({course:4,rounds:1}));
  assert.equal(s.counts.length,7);
  for(const c of game.courses){
    assert.ok(c.order.every(i=>i>=0&&i<s.counts.length));
    assert.equal(c.moves.length,c.order.length);
  }
  assert.deepEqual(game.courses[4].moves,['Side bends','Calf raises','Side steps','Side reaches']);
  assert.deepEqual(game.courses[5].moves,['Calf raises','Squats','Side steps','Side bends']);
});

test('trainer demonstrates calf raises, side steps and side bends with changing geometry',()=>{
  // Elapsed seconds into each work interval of the gentle course, whose
  // order is side bends, calf raises, side steps (6s prep, 45s spans).
  for(const [elapsed,name] of [[7,'Side bends'],[52,'Calf raises'],[97,'Side steps']]){
    const settings=game.configure({course:4,rounds:1,guided:true});
    const frame=time=>{
      const s=game.create(null,settings);
      game.update(s,{dt:time,remaining:settings.duration-elapsed});
      return game.draw(s,{aspect:.8});
    };
    const before=frame(7),after=frame(7.3);
    assert.ok(has({shapes:before},new RegExp(name)));
    const faces=before.find(x=>x.type==='mesh').faces;
    assert.ok(faces.length>30 && faces.flat().every(Number.isFinite));
    assert.notDeepEqual(faces,after.find(x=>x.type==='mesh').faces);
  }
});
