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
function harness(native=false,touchOnly=false,pathname="/"){
 const nodes=new Map();const callbacks=[];const commands=[];
 function el(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,textContent:'',value:'',style:{},classList:{add(){}},options:[],add(option){this.options.push(option)},addEventListener(){},getBoundingClientRect(){return {left:0,top:0,width:800,height:450}},getContext(){const noop=()=>{};return new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k]||noop})}});return nodes.get(id)}
 const storage=new Map();
 const context=vm.createContext({Option:class {constructor(text,value){Object.assign(this,{text,value})}},document:{getElementById:el,body:el('body'),documentElement:{},addEventListener(){}},location:{pathname},navigator:{},window:native?{webkit:{messageHandlers:{khelbox:{postMessage:v=>commands.push(v)}}}}:{khelboxTouchOnly:touchOnly},performance:{now:()=>100},devicePixelRatio:1,requestAnimationFrame:f=>callbacks.push(f),cancelAnimationFrame(){},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},console});
 const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 vm.runInContext(html.split('<script>')[1].split('</script>')[0],context);
 return {el,commands,storage,context,render:t=>callbacks.shift()(t)};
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
 h.el('stop').onclick();assert.equal(h.commands.at(-1),'stop');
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
