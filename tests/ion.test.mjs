import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcade} from '../web/engine.js';
import game from '../games/ion-drift.js';

const arcade = () => createArcade([{...game,id:'ion-drift'}]);
function advance(s,seconds,drive={},fps=60) {
  for(let i=0;i<Math.round(seconds*fps);i++)game.update(s,{dt:1/fps,drive});
}

test('Ion Drift handles thrust, drift, braking and reverse independently of frame rate',()=>{
  const a=game.create(), b=game.create();
  advance(a,1,{walk:1,turn:.25},30);
  advance(b,1,{walk:1,turn:.25},120);
  for(const key of ['x','y','z','vx','vy','vz','yaw','bank'])assert.equal(a[key],b[key]);
  assert.ok(a.bank>0 && a.vx>0 && a.vz>10 && a.y!==game.create().y);
  const speed=a.vz;
  advance(a,.25);
  advance(b,.25,{walk:-1});
  assert.ok(a.vz<speed && a.vz>b.vz && b.vz>0);
  advance(b,1,{walk:-1});
  assert.ok(b.vz<0);
});

test('boost gives extra thrust, depletes and cools down',()=>{
  const a=game.create(), b=game.create();
  advance(a,1,{walk:1,boost:true});
  advance(b,1,{walk:1});
  assert.ok(a.vz>b.vz && a.energy<b.energy);
  const s=game.create();
  s.energy=1;
  advance(s,.1,{walk:1,boost:true});
  assert.ok(s.lock>0 && !s.boost);
  advance(s,2);
  assert.ok(!s.lock && s.energy>20);
  advance(s,.1,{walk:1,boost:true});
  assert.ok(s.boost);
});

test('rocks bounce the hull, damage scales with speed, and one contact has a cooldown',()=>{
  const s=game.create();
  const impact=v=>{
    Object.assign(s,{x:13,z:56.81,vz:v});
    game.update(s,{dt:1/120});
    assert.ok(s.vz<0 && s.z<57);
  };
  impact(3);assert.equal(s.hull,100);
  impact(10);const hp=s.hull;assert.ok(hp<100 && hp>85);
  impact(24);assert.equal(s.hull,hp);
  s.hit=0;impact(24);assert.ok(s.hull<hp-20);
  s.hit=0;s.hull=1;impact(24);
  assert.ok(s.done && s.hull===0);
  assert.match(game.finish(s),/Hull breached/);
});

test('a drop accelerates under gravity, rebounds on landing and settles on the landing gear',()=>{
  const s=game.create(),rest=s.y;
  s.y+=28;
  advance(s,1);
  assert.ok(Math.abs(s.vy+6.4)<.001 && s.y>rest);
  advance(s,5);
  assert.ok(s.hull<100 && Math.abs(s.y-rest)<.01);
});

test('steering through the canyon rescues the convoy at three throttle settings',()=>{
  for(const throttle of [.7,.85,1]){
    const s=game.create();
    const gates=[[0,112],[96,326],[-61,548],[-16,804]];
    const relays=[];
    // Use only thrust and steering. The craft must travel between all four goals.
    while(!s.done && s.t<game.duration){
      const step=s.step,[x,z]=gates[step];
      const bearing=Math.atan2(x-s.x,z-s.z)-s.yaw;
      const angle=Math.atan2(Math.sin(bearing),Math.cos(bearing));
      const turn=Math.min(1,Math.max(-1,3*(angle-.115*s.omega)));
      game.update(s,{dt:1/60,drive:{walk:Math.abs(angle)>.75?0:throttle,turn}});
      if(s.step!==step)relays.push(s.score);
    }
    assert.deepEqual(relays.slice(0,3),[250,500,750]);
    assert.ok(s.score>1250 && s.done && s.step===4);
    assert.match(game.finish(s),/312 survivors/);
  }
});

test('calibrated pilots independently lean, raise hands, boost and brake',()=>{
  const a=arcade();
  const pilot=(x,y=.45,hands=0)=>{
    const p=Array(33).fill(null);
    for(const [id,dx] of [[11,-.05],[12,.05],[15,-.18],[16,.18]]) {
      p[id]={x:x+dx,y:y-(id>=15 && id-15<hands ? .1 : 0),confidence:1};
    }
    return p;
  };
  a.tracker.observe(pilot(.25),pilot(.75),true);
  a.start('ion-drift',2);
  a.tracker.observe(pilot(.29,.45,2),pilot(.75,.45,1));
  const frame=a.tick(.15,[],.85);
  const one=frame.shapes[0].flight,two=frame.second.shapes[0].flight;
  assert.ok(one.boost && !two.boost && one.speed>two.speed && two.speed>0);
  assert.ok(one.yaw>0 && two.yaw===0);
  a.tracker.observe(pilot(.25,.53,2),pilot(.75,.45,1));
  const next=a.tick(.1,[],.85);
  assert.ok(next.shapes[0].flight.speed<one.speed && !next.shapes[0].flight.boost);
  assert.ok(next.second.shapes[0].flight.speed>two.speed);
});

test('earlier relays cannot be skipped and the eclipse ends an unfinished mission',()=>{
  const s=game.create();
  Object.assign(s,{x:-16,z:804});
  advance(s,.1);
  assert.equal(s.step,0);
  const a=arcade();
  a.start('ion-drift');
  let result;
  for(let i=0;i<1201;i++)result=a.tick(.15,[],16/9);
  assert.equal(result.playing,false);
  assert.match(result.message,/eclipse/);
});

test('takeoff, manual climb, level flight, descent and a second takeoff',()=>{
  const s=game.create();
  advance(s,3,{walk:1});
  assert.ok(Math.abs(s.y-13)<.1 && s.z>40);
  advance(s,2,{climb:1});
  assert.ok(s.y>32 && s.pitch>.2);
  advance(s,3);
  const captured=s.y;
  advance(s,2,{walk:1});
  assert.ok(Math.abs(s.y-captured)<.2 && Math.abs(s.vy)<.1);
  advance(s,6,{climb:-1});
  assert.equal(s.altitude,null);
  assert.equal(s.hull,100);
  advance(s,2,{walk:1});
  assert.ok(s.y>12);
});

test('flight clears a rock and cannot collect a relay by overflying it',()=>{
  const s=game.create();
  advance(s,7,{climb:1});
  assert.equal(s.y,64);
  Object.assign(s,{x:13,z:56,vz:22});
  advance(s,.6,{walk:1});
  assert.ok(s.z>68 && s.hull===100);
  Object.assign(s,{x:0,z:112,vz:0});
  advance(s,.1);
  assert.equal(s.step,0);
  const scene=game.draw(s,{aspect:16/9})[0].flight;
  assert.ok(scene.goal.dy< -50 && scene.agl>60);
  advance(s,4.5,{climb:-1});
  assert.equal(s.step,1);
  assert.equal(s.score,250);
});

test('motion controls can climb, level out and descend',()=>{
  const s=game.create();
  const fly=(shoulder,wrist,seconds)=>{
    const joints=[];
    joints[11]={x:.4,y:shoulder};joints[12]={x:.6,y:shoulder};
    joints[15]={y:wrist};
    for(let i=0;i<seconds*30;i++)game.update(s,{dt:1/30,pose:{joints}});
  };
  fly(.45,.31,3);
  assert.ok(Math.abs(s.y-13)<.1);
  fly(.45,.04,2);
  assert.ok(s.y>32);
  fly(.45,.45,3);
  assert.ok(s.y>32 && Math.abs(s.vy)<.2);
  fly(.61,.72,2);
  assert.ok(s.y<18 && s.vy<0);
});
