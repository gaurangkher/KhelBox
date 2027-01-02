import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calibrate,hands} from '../web/engine.js';
test('browser and iOS share identical packaged HTML',()=>{
 const web=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 assert.equal(web,readFileSync(new URL('../ios/Resources/index.html',import.meta.url),'utf8'));
 assert.ok(web.includes('khelboxFrame'));assert.ok(!web.includes('/*SCRIPT*/'));
});
test('Vision mapped 33-slot pose can calibrate same as Android',()=>{
 const p=Array.from({length:33},()=>({x:0,y:0,confidence:0}));
 for(const [i,x,y] of [[11,.4,.4],[12,.6,.4],[15,.15,.4],[16,.85,.4]]) p[i]={x,y,confidence:.99};
 const b=calibrate(p);assert.ok(b);assert.equal(hands(p,b).length,2);
});
import vm from 'node:vm';
function harness(native=false,touchOnly=false,pathname="/",storage=new Map()){
 const nodes=new Map();const callbacks=[];const commands=[];
 function el(id){if(!nodes.has(id))nodes.set(id,{id,hidden:['wellnessCategory','wellnessRecent','yogaGame','yogaActive','yogaDone','sunGame','sunActive','sunDone','mobilityGame','mobilityActive','mobilityDone','balanceGame','balanceActive','balanceDone','breathingGame','breathingActive','breathingDone'].includes(id),disabled:false,checked:['mobilityVoice','balanceVoice','sunVoice','breathingHolds'].includes(id),textContent:'',value:'',dataset:{},children:[],style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},options:[],add(option){this.options.push(option)},append(...kids){this.children.push(...kids)},appendChild(kid){this.children.push(kid);return kid},focus(){},addEventListener(){},getBoundingClientRect(){return {left:0,top:0,width:800,height:450}},getContext(){const noop=()=>{};return new Proxy({createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k]||noop})}});return nodes.get(id)}
 function createElement(tag){
  const node=el('created-'+nodes.size+'-'+tag);
  Object.defineProperty(node,'id',{get(){return node._id},set(value){node._id=value;nodes.set(value,node)}});
  return node;
 }
 let clock=100;
 const context=vm.createContext({Option:class {constructor(text,value){Object.assign(this,{text,value})}},document:{getElementById:el,createElement,body:el('body'),documentElement:{},addEventListener(){}},location:{pathname},navigator:{},window:native?{webkit:{messageHandlers:{khelbox:{postMessage:v=>commands.push(v)}}}}:{khelboxTouchOnly:touchOnly},performance:{now:()=>clock},devicePixelRatio:1,requestAnimationFrame:f=>callbacks.push(f),cancelAnimationFrame(){},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},console});
 const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 vm.runInContext(html.split('<script>')[1].split('</script>')[0],context);
 return {el,commands,storage,context,render:t=>{clock=t;for(const cb of callbacks.splice(0))cb(t)}};
}
test('web UI demo starts, renders, and resets',()=>{
 const h=harness();h.el('demo').onclick();assert.equal(h.el('overlay').hidden,true);h.render(110);
 h.el('reset').onclick();assert.equal(h.el('overlay').hidden,false);assert.equal(h.el('heading').textContent,'Ready to play?');
});
test('native iPhone UI sends start and stop and accepts a pose frame',async()=>{
 const h=harness(true);await h.el('camera').onclick();assert.equal(h.commands[0],'start');
 const points=Array.from({length:33},()=>({x:0,y:0,confidence:0}));
 for(const [i,x,y] of [[11,.4,.4],[12,.6,.4],[15,.15,.4],[16,.85,.4]])points[i]={x,y,confidence:1};
 h.context.window.khelboxFrame({version:1,ageMs:0,points,fps:20,inferenceMs:10});
 h.el('calibrate').onclick();h.render(110);
 assert.equal(h.el('play').disabled,false);h.el('play').onclick();assert.equal(h.el('overlay').hidden,true);
 // Calibration searches for two players pose-only; the round locks to one
 // player and Star Garden never runs the hand model.
 assert.ok(h.commands.includes('config:2:none:1'));
 assert.equal(h.commands.at(-1),'config:1:none:0');
 h.el('stop').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');
});

test('Android offline touch mode omits camera controls and plays without a hub',()=>{
 const h=harness(false,true);
 assert.equal(h.el('camera').hidden,true);
 h.el('demo').onclick();assert.equal(h.el('overlay').hidden,true);
 h.render(110);h.el('stop').onclick();
 assert.equal(h.el('camera').hidden,true);
 assert.equal(h.el('heading').textContent,'Ready to play?');
});
test('Android bundled receiver equals web package; offline touch has no native camera dependency',()=>{
 const web=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 assert.equal(web,readFileSync(new URL('../android/app/src/main/assets/arcade/index.html',import.meta.url),'utf8'));
 const touch=readFileSync(new URL('../android/app/src/main/assets/arcade/touch.html',import.meta.url),'utf8');
 assert.equal(touch,web.replace('<script>','<script>window.khelboxTouchOnly=true;'));
});

test('switch games without carrying over the round or best score', () => {
  const h = harness();
  const picker = h.el('game');
  assert.equal(picker.value, 'star-garden');
  assert.ok(picker.options.some(o => o.value === 'meteor-catch'));
  h.storage.set('khelbox-best', 40);
  h.storage.set('khelbox-best-meteor-catch', 15);
  h.el('demo').onclick();
  picker.value = 'meteor-catch';
  picker.onchange();
  assert.equal(h.el('time').textContent, 30);
  assert.equal(h.el('best').textContent, 15);
  assert.equal(h.el('overlay').hidden, false);
  assert.match(h.el('instruction').textContent, /meteor/);
  h.el('play').onclick();
  h.render(200);
  assert.equal(h.el('overlay').hidden, true);
  picker.value = 'star-garden';
  picker.onchange();
  assert.equal(h.el('best').textContent, 40);
  assert.equal(h.el('time').textContent, 45);
  assert.equal(h.el('score').textContent, 0);
});

test('two-player camera round continues with one player, pauses with none and resets to solo', async () => {
  const h = harness(true);
  await h.el('camera').onclick();
  const body = x => {
    const p = Array(33).fill(null);
    for (const [i, dx] of [[11,-.05], [12,.05], [15,-.2], [16,.2]])
      p[i] = {x:x+dx, y:.4, confidence:1};
    return p;
  };
  const send = (points, secondPoints, ageMs=0) =>
    h.context.window.khelboxFrame({version:1, points, secondPoints, ageMs});
  const left = body(.25), right = body(.75);
  h.el('calibrate').onclick();
  send(right, left);
  h.render(110);
  assert.equal(h.el('secondScore').hidden, false);
  h.el('play').onclick();
  const target = vm.runInContext('round.second.shapes[0]', h.context);
  right[15] = {x:.75+(target.x-.5)*.4*1.14, y:.4+(target.y*1.06-.48)*.4, confidence:1};
  send(right);
  h.render(250);
  assert.equal(h.el('score2').textContent, 10);
  assert.equal(h.el('score').textContent, 0);
  assert.equal(h.el('pause').hidden, true);
  send([]);
  h.render(350);
  assert.equal(h.el('pause').hidden, false);
  send(left, right, 850);
  h.render(450);
  assert.equal(h.el('pause').hidden, false);
  send(left);
  h.render(550);
  assert.equal(h.el('pause').hidden, true);
  h.el('reset').onclick();
  h.el('calibrate').onclick();
  h.render(650);
  assert.equal(h.el('secondScore').hidden, true);
  assert.equal(h.el('play').disabled, false);
  h.el('play').onclick();
  assert.equal(vm.runInContext('round.second', h.context), undefined);
});

test('Sky Harvest scores a calibrated wrist sweep and ignores re-entry after tracking loss', async () => {
  const h = harness(true);
  h.el('game').value = 'sky-harvest';
  h.el('game').onchange();
  await h.el('camera').onclick();
  const points = Array(33).fill(null);
  for (const [id,x] of [[11,.4],[12,.6],[15,.15],[16,.85]]) points[id] = {x,y:.4,confidence:1};
  const send = frame => h.context.window.khelboxFrame({version:1,ageMs:0,points:frame});
  send(points);
  h.el('calibrate').onclick();
  h.el('play').onclick();
  for (let t=200; t<=900; t+=100) h.render(t);
  const target = vm.runInContext('round.shapes.find(s => s.type === "fruit" && s.radius)', h.context);
  const bounds = calibrate(points);
  points[16].confidence = 0;
  function move(x, time) {
    points[15] = {x, y:bounds.top + target.y*(bounds.bottom-bounds.top), confidence:1};
    send(points);
    h.render(time);
  }
  move(bounds.left, 910);
  send([]);
  h.render(920);
  assert.equal(h.el('pause').hidden, false);
  move(bounds.right, 930);
  assert.equal(h.el('score').textContent, 0);
  move(bounds.left, 940);
  assert.ok(h.el('score').textContent >= 10);
});

test('Sky Harvest processes only the latest pending image and restores two-player detection on reset', async () => {
  const h = harness();
  const video = h.el('preview');
  let worker, onFrame, stopped = false, terminated = false;
  const sent = [];
  Object.assign(video, {
    videoWidth:640, videoHeight:480, readyState:4, play:async () => {},
    requestVideoFrameCallback(callback) { onFrame = callback; return 1 },
    cancelVideoFrameCallback() { onFrame = null }
  });
  Object.assign(h.context, {
    URL, Blob, setTimeout, clearTimeout, OffscreenCanvas:class {},
    createImageBitmap:async v => ({index:v.index}),
    Worker:class {
      constructor() { worker = this }
      postMessage(message) { sent.push(message) }
      terminate() { terminated = true }
    }
  });
  h.context.location.href = 'http://localhost:8080/';
  h.context.navigator.mediaDevices = {getUserMedia:async () => ({
    getTracks:() => [{stop() { stopped = true }}]
  })};
  h.el('game').value = 'sky-harvest';
  h.el('game').onchange();
  await h.el('camera').onclick();
  assert.ok(sent.shift().config);
  worker.onmessage({data:{ready:true}});
  const capture = async index => {
    video.index = index;
    onFrame();
    await new Promise(resolve => setImmediate(resolve));
  };
  const points = Array(33).fill(null);
  for (const [i,x] of [[11,.4],[12,.6],[15,.15],[16,.85]]) points[i] = {x,y:.4,confidence:1};
  const respond = async () => {
    worker.onmessage({data:{points}});
    await new Promise(resolve => setImmediate(resolve));
  };
  await capture(1);
  const calibration = sent.shift();
  assert.equal(calibration.players,2);
  assert.equal(calibration.handMode,'none');
  assert.equal(calibration.benchmark,true);
  await respond();
  h.el('calibrate').onclick();
  h.el('play').onclick();
  await capture(2);
  await capture(3);
  await capture(4);
  // One inference in flight, plus one optical-flow frame between inferences.
  assert.equal(sent.length,2);
  const round = sent.shift();
  assert.equal(round.players,1);
  assert.equal(round.handMode,'palm');
  assert.equal(round.benchmark,false);
  assert.equal(round.flow,true);
  assert.equal(sent.shift().flowImage.index,3);
  worker.onmessage({data:{flow:null}});
  await respond();
  assert.equal(sent.shift().image.index,4);
  h.el('reset').onclick();
  await respond();
  await capture(5);
  const restored = sent.shift();
  assert.equal(restored.players,2);
  assert.equal(restored.handMode,'none');
  h.el('stop').onclick();
  await respond();
  assert.ok(terminated && stopped);
  assert.equal(onFrame,null);
  assert.equal(h.el('connection').textContent,'Choose a controller');
});

test('Yoga Coach selection, camera-free lesson, pause, skip and return to arcade',()=>{
 const h=harness();h.el('categoryWellness').onclick();h.el('openYoga').onclick();assert.equal(h.el('arcadeGame').hidden,true);
 h.el('yogaSession-morning').onclick();h.el('yogaPractice').onclick();
 for(let t=200;t<=4400;t+=100)h.render(t);
 assert.equal(h.el('yogaPose').textContent,'Mountain');assert.match(h.el('yogaProgress').textContent,/Morning mobility/);
 h.el('yogaPause').onclick();h.render(4500);const before=h.el('yogaTime').textContent;h.render(5500);assert.equal(h.el('yogaTime').textContent,before);
 h.el('yogaPause').onclick();
 for(let i=0;i<7;i++)h.el('yogaSkip').onclick();
 assert.equal(h.el('yogaDone').hidden,false);assert.match(h.el('yogaFormSummary').textContent,/no form assessment/);
 h.el('categoryArcade').onclick();h.el('demo').onclick();assert.equal(h.el('overlay').hidden,true);
});
test('Yoga native motion bridge auto frames and freezes the hold on stale tracking',()=>{
 const h=harness(true);h.el('categoryWellness').onclick();h.el('openYoga').onclick();h.el('yogaStart').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'start');
 const points=vm.runInContext("Array.from({length:33},(_,i)=>{const a=yogaReference('mountain')[i];return a?{x:a[0],y:a[1],confidence:1}:{x:0,y:0,confidence:0}})",h.context);
 for(let t=200;t<=5100;t+=100){h.context.window.khelboxFrame({version:1,ageMs:0,imageAspect:1.12,points});h.render(t)}
 assert.equal(h.el('yogaPhase').textContent,'Hold gently');
 h.render(6100);assert.equal(h.el('yogaPhase').textContent,'Find your frame');
 const before=h.el('yogaTime').textContent;h.render(8100);assert.equal(h.el('yogaTime').textContent,before);
 h.el('yogaEnd').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');
});
test('Wellness is a separate category with a browsable activity library and explicit back navigation',()=>{
 const h=harness();
 assert.equal(h.el('arcadeGame').hidden,false);assert.equal(h.el('wellnessCategory').hidden,true);
 h.el('categoryWellness').onclick();
 assert.equal(h.el('categoryWellness')['aria-pressed'],'true');assert.equal(h.el('categoryArcade')['aria-pressed'],'false');
 assert.equal(h.el('arcadeGame').hidden,true);assert.equal(h.el('arcadeFooter').hidden,true);
 assert.equal(h.el('wellnessCategory').hidden,false);assert.equal(h.el('yogaGame').hidden,true);
 assert.equal(h.el('wellnessYogaSessions').textContent,'5 guided sessions');
 h.el('openYoga').onclick();assert.equal(h.el('wellnessCategory').hidden,true);assert.equal(h.el('yogaGame').hidden,false);
 h.el('wellnessBack').onclick();assert.equal(h.el('wellnessCategory').hidden,false);assert.equal(h.el('yogaGame').hidden,true);
 h.el('categoryArcade').onclick();assert.equal(h.el('arcadeGame').hidden,false);assert.equal(h.el('wellnessCategory').hidden,true);
});
test('Category transitions clean up native camera, session and game state',()=>{
 const h=harness(true);
 h.el('camera').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'start');
 h.el('categoryWellness').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');
 h.el('openYoga').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop'); // opening doesn't request camera
 h.el('yogaStart').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'start');
 h.el('wellnessBack').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');h.render(500);
 assert.equal(h.el('wellnessCategory').hidden,false);assert.equal(h.el('yogaActive').hidden,true);
 h.el('openYoga').onclick();h.el('yogaStart').onclick();h.el('categoryArcade').onclick();
 assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');assert.equal(h.el('arcadeGame').hidden,false);
});
test('Wellness recent practice records completed activity only, persists minimal data, and can be cleared',()=>{
 const storage=new Map(),h=harness(false,false,"/",storage),key='khelbox-wellness-last-practice-v1';
 h.el('categoryWellness').onclick();h.el('openYoga').onclick();h.el('yogaPractice').onclick();
 for(let i=0;i<4;i++)h.el('yogaSkip').onclick();
 assert.equal(storage.has(key),false);
 h.el('yogaAgain').onclick();h.el('yogaPractice').onclick();
 for(let t=200;t<=24500;t+=100)h.render(t);
 for(let i=0;i<3;i++)h.el('yogaSkip').onclick();
 const entry=JSON.parse(storage.get(key));
 assert.deepEqual(Object.keys(entry).sort(),['activity','at','completed','session','total','unit']);
 assert.equal(entry.unit,'poses');
 assert.equal(entry.completed,1);assert.equal(entry.total,4);
 h.el('wellnessBack').onclick();assert.equal(h.el('wellnessRecent').hidden,false);
 assert.equal(h.el('wellnessRecentName').textContent,'Yoga Coach · Daily reset');
 const reloaded=harness(false,false,"/",storage);reloaded.el('categoryWellness').onclick();
 assert.equal(reloaded.el('wellnessRecent').hidden,false);
 reloaded.el('wellnessClearHistory').onclick();assert.equal(reloaded.el('wellnessRecent').hidden,true);assert.equal(storage.has(key),false);
});
test('Exiting unfinished practice does not create history',()=>{
 const storage=new Map(),h=harness(false,false,"/",storage);h.el('categoryWellness').onclick();h.el('openYoga').onclick();
 h.el('yogaPractice').onclick();h.render(200);h.el('categoryWellness').onclick();
 assert.equal(storage.has('khelbox-wellness-last-practice-v1'),false);
 assert.equal(h.el('wellnessCategory').hidden,false);assert.equal(h.el('yogaGame').hidden,true);
});
test('Sun flow is a separate wellness activity, follows timed guide and records only completed steps',()=>{
 const storage=new Map(),h=harness(false,false,"/",storage);
 h.el('categoryWellness').onclick();h.el('openSun').onclick();assert.equal(h.el('sunGame').hidden,false);assert.equal(h.el('yogaGame').hidden,true);
 h.el('sunTwo').onclick();h.el('sunPractice').onclick();h.render(200);assert.equal(h.el('sunPose').textContent,'Prayer pose');assert.match(h.el('sunProgress').textContent,/1 of 23/);
 h.el('sunPause').onclick();const before=h.el('sunTime').textContent;h.render(300);h.render(1200);assert.equal(h.el('sunTime').textContent,before);
 h.el('sunPause').onclick();h.el('sunManual').onclick();h.render(1300);assert.equal(h.el('sunPose').textContent,'Raised arms');
 for(let i=0;i<22;i++)h.el('sunSkip').onclick();
 assert.equal(h.el('sunDone').hidden,false);assert.match(h.el('sunAssessmentSummary').textContent,/no camera assessment/);
 const saved=JSON.parse(storage.get('khelbox-wellness-last-practice-v1'));assert.equal(saved.activity,'sun');assert.equal(saved.completed,1);assert.equal(saved.total,23);
 h.el('sunBack').onclick();assert.match(h.el('wellnessRecentName').textContent,/Surya Namaskar/);
 h.el('openYoga').onclick();assert.equal(h.el('sunGame').hidden,true);assert.equal(h.el('yogaGame').hidden,false);
});
test('Sun native bridge requires distinct frame sequence, advances after stable pose, and stops on exit',()=>{
 const h=harness(true);h.el('categoryWellness').onclick();h.el('openSun').onclick();assert.equal(h.commands.includes('start'),false);h.el('sunStart').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'start');
 const points=vm.runInContext("Array.from({length:33},(_,i)=>{const a=sunReference('prayer')[i];return a?{x:a[0],y:a[1],confidence:1}:{x:0,y:0,confidence:0}})",h.context);
 for(let t=200;t<=5200;t+=100){h.context.window.khelboxFrame({version:1,seq:1,ageMs:0,imageAspect:1.12,points});h.render(t)}
 assert.equal(h.el('sunPose').textContent,'Prayer pose');
 for(let t=5300;t<=6500;t+=100){h.context.window.khelboxFrame({version:1,seq:t,ageMs:0,imageAspect:1.12,points});h.render(t)}
 assert.equal(h.el('sunPose').textContent,'Raised arms');
 h.render(7200);assert.equal(h.el('sunPhase').textContent,'Find your frame');
 h.el('sunBack').onclick();assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');assert.equal(h.el('sunActive').hidden,true);
 h.el('categoryArcade').onclick();h.el('demo').onclick();assert.equal(h.el('overlay').hidden,true);
});

test('wrist dwell survives category navigation and cancels on tracking loss',()=>{
  const h=harness(true), {document,window}=h.context;
  let hits=0,control=h.el('categoryWellness');
  document.querySelector=()=>null;
  h.el('motionCursor').parentElement=document.body;
  document.elementFromPoint=()=>({closest:()=>control});
  Object.assign(window,{innerWidth:800,innerHeight:450});
  h.el('motionCursor').style.setProperty=()=>{};
  control.click=()=>{hits++;control.onclick()};
  h.el('motionToggle').onclick();
  const points=Array(33).fill(null);
  points[16]={x:.5,y:.5,confidence:1};
  function point(t){window.khelboxFrame({version:1,points,ageMs:0});h.render(t)}
  for(let t=120;t<=700;t+=20)point(t);
  h.render(1400);
  assert.equal(h.el('motionCursor').hidden,true);
  for(let t=1420;t<=3600;t+=20)point(t);
  assert.equal(hits,1);
  assert.equal(h.el('wellnessCategory').hidden,false);
  assert.deepEqual(h.commands.filter(c=>!c.startsWith('config:')),['start']);
  points[16]={x:.7,y:.5,confidence:1};
  control=h.el('openYoga');
  control.click=()=>control.onclick();
  for(let t=3620;t<=4800;t+=20)point(t);
  assert.equal(h.el('yogaGame').hidden,false);
  h.el('motionToggle').onclick();
  assert.deepEqual(h.commands.filter(c=>!c.startsWith('config:')),['start','stop']);
});

test('catalog declares which games need the hand model',()=>{
  const h = harness();
  const modes = vm.runInContext(
    'Object.fromEntries(arcade.catalog.map(g => [g.id, g.handTracking]))', h.context);
  assert.equal(modes['star-garden'],'none');
  assert.equal(modes['meteor-catch'],'none');
  assert.equal(modes['tempo-circuit'],'none');
  assert.equal(modes['ion-drift'],'none');
  assert.equal(modes['sky-harvest'],'palm');
  assert.equal(modes['pulse-reach'],'pinch');
});

test('Mobility and Balance are catalog activities with follow-along sessions and history units',()=>{
 const storage=new Map(),h=harness(false,false,"/",storage);
 h.el('categoryWellness').onclick();
 assert.equal(h.el('wellnessMobilitySessions').textContent,'3 guided sessions');
 assert.equal(h.el('wellnessBalanceSessions').textContent,'2 guided sessions');
 h.el('openMobility').onclick();assert.equal(h.el('mobilityGame').hidden,false);
 h.el('mobilitySession-desk').onclick();h.el('mobilityPractice').onclick();
 for(let t=200;t<=4400;t+=100)h.render(t);
 assert.equal(h.el('mobilityPose').textContent,'Cactus chest opener');
 h.el('mobilityPause').onclick();h.render(4500);
 const before=h.el('mobilityTime').textContent;h.render(5500);
 assert.equal(h.el('mobilityTime').textContent,before);
 h.el('mobilityPause').onclick();
 for(let i=0;i<5;i++)h.el('mobilitySkip').onclick();
 assert.equal(h.el('mobilityDone').hidden,false);
 h.el('mobilityBack').onclick();assert.equal(h.el('wellnessCategory').hidden,false);
 h.el('openBalance').onclick();assert.equal(h.el('balanceGame').hidden,false);
 h.el('balancePractice').onclick();
 for(let t=200;t<=4400;t+=100)h.render(t);
 assert.equal(h.el('balancePose').textContent,'Weight shifts');
 for(let i=0;i<6;i++)h.el('balanceSkip').onclick();
 assert.equal(h.el('balanceDone').hidden,false);
 // Everything skipped: no history entry.
 assert.equal(storage.has('khelbox-wellness-last-practice-v1'),false);
 h.el('categoryArcade').onclick();h.el('demo').onclick();
 assert.equal(h.el('overlay').hidden,true);
});
test('Mobility camera mode counts calf raises after baseline calibration',()=>{
 const h=harness(true);
 h.el('categoryWellness').onclick();h.el('openMobility').onclick();
 h.el('mobilitySession-wake').onclick();h.el('mobilityStart').onclick();
 assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'start');
 const points=vm.runInContext("Array.from({length:33},(_,i)=>{const a=yogaReference('mountain')[i];return a?{x:a[0],y:a[1],confidence:1}:{x:0,y:0,confidence:0}})",h.context);
 // Skip marching and reach to land on calf raises, then feed flat/raised ankles.
 h.el('mobilitySkip').onclick();h.el('mobilitySkip').onclick();
 for(let t=200;t<=5100;t+=100){h.context.window.khelboxFrame({version:1,ageMs:0,imageAspect:1.12,points});h.render(t)}
 assert.equal(h.el('mobilityPose').textContent,'Calf raises');
 const raised=points.map(p=>({...p}));raised[27]={...raised[27],y:.888};raised[28]={...raised[28],y:.888};
 let t=5200;
 for(let rep=0;rep<3;rep++){
  for(let i=0;i<4;i++){t+=100;h.context.window.khelboxFrame({version:1,ageMs:0,imageAspect:1.12,points:raised});h.render(t)}
  for(let i=0;i<4;i++){t+=100;h.context.window.khelboxFrame({version:1,ageMs:0,imageAspect:1.12,points});h.render(t)}
 }
 assert.match(h.el('mobilityTime').textContent,/3 \/ 10/);
 h.el('mobilityBack').onclick();
 assert.equal(h.commands.filter(c=>!c.startsWith('config:')).at(-1),'stop');
});
test('Breathing pacer runs without camera, pauses, and records minutes',()=>{
 const storage=new Map(),h=harness(false,false,"/",storage);
 h.el('categoryWellness').onclick();h.el('openBreathing').onclick();
 assert.equal(h.el('breathingGame').hidden,false);
 h.el('breathingPattern-box').onclick();h.el('breathingLength-1').onclick();
 h.el('breathingBegin').onclick();h.render(200);
 assert.equal(h.el('breathingPhase').textContent,'Breathe in');
 for(let t=300;t<=4300;t+=100)h.render(t);
 assert.equal(h.el('breathingPhase').textContent,'Pause');
 h.el('breathingPause').onclick();h.render(4400);
 const before=h.el('breathingTime').textContent;h.render(6400);
 assert.equal(h.el('breathingTime').textContent,before);
 h.el('breathingPause').onclick();
 for(let t=6500;t<=62500;t+=250)h.render(t);
 assert.equal(h.el('breathingDone').hidden,false);
 const saved=JSON.parse(storage.get('khelbox-wellness-last-practice-v1'));
 assert.equal(saved.activity,'breathing');assert.equal(saved.unit,'minutes');
 assert.equal(saved.completed,1);assert.equal(saved.total,1);
 h.el('breathingBack').onclick();
 assert.match(h.el('wellnessRecentDetails').textContent,/1 of 1 minutes completed/);
});
test('Sun four rounds and gentle pace follow-along',()=>{
 const h=harness();
 h.el('categoryWellness').onclick();h.el('openSun').onclick();
 h.el('sunFour').onclick();assert.equal(h.el('sunFour')['aria-pressed'],'true');
 h.el('sunPace-gentle').onclick();assert.equal(h.el('sunPace-gentle')['aria-pressed'],'true');
 h.el('sunPractice').onclick();h.render(200);
 assert.match(h.el('sunProgress').textContent,/1 of 45/);
 assert.equal(h.el('sunTime').textContent,16);
 for(let t=300;t<=16500;t+=250)h.render(t);
 assert.equal(h.el('sunPose').textContent,'Raised arms');
});

test('instructor model is an external asset, not embedded in the HTML',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const web=read('web/index.html');
 assert.ok(web.length<3_000_000,'generated HTML stays pushable: '+web.length);
 assert.ok(!web.includes('INSTRUCTOR_MODEL'));
 assert.ok(web.includes("assets/instructor/instructor.glb"));
 assert.ok(web.includes('khelbox-asset://instructor/instructor.glb'));
 assert.equal(web,read('ios/Resources/index.html'));
 const touch=read('android/app/src/main/assets/arcade/touch.html');
 assert.ok(touch.includes('window.khelboxTouchOnly=true'));
 assert.ok(touch.includes("assets/instructor/instructor.glb"));
 // Packaging/serving wiring per platform.
 assert.match(read('web/sw.js'),/khelbox-shell-wellness-v4/);
 assert.match(read('web/sw.js'),/\.\/assets\/instructor\/instructor\.glb/);
 assert.match(read('ios/project.yml'),/\.\.\/web\/assets\/instructor\/instructor\.glb/);
 const swift=read('ios/Sources/KhelBox.swift');
 assert.match(swift,/khelbox-asset/);
 assert.match(swift,/assets\/instructor\/instructor\.glb/);
 assert.match(swift,/model\/gltf-binary/);
 const kotlin=read('android/app/src/main/java/com/khelbox/motion/MainActivity.kt');
 assert.match(kotlin,/"assets\/instructor\/instructor\.glb"/);
 assert.match(kotlin,/model\/gltf-binary/);
 assert.match(kotlin,/shouldInterceptRequest/);
 assert.match(read('android/app/build.gradle.kts'),/copyInstructorModel/);
 assert.match(read('scripts/build.mjs'),/separate asset/);
});
