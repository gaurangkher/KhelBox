import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calibrate,hands,newRound,step} from '../web/engine.js';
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
test('portrait canvas collision accounts for aspect ratio',()=>{
 let s=newRound(()=>.5);const pos={x:s.target.x+.1,y:s.target.y};
 s=step(s,.14,[pos],()=>.9,.6);assert.equal(s.score,10);
 let wide=newRound(()=>.5);wide=step(wide,.14,[pos],()=>.9,16/9);assert.equal(wide.score,0);
});
import vm from 'node:vm';
function harness(native=false,touchOnly=false,pathname="/"){
 const nodes=new Map();const callbacks=[];const commands=[];
 function el(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,textContent:'',value:'',style:{},classList:{add(){}},addEventListener(){},getBoundingClientRect(){return {left:0,top:0,width:800,height:450}},getContext(){const noop=()=>{};return new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k]||noop})}});return nodes.get(id)}
 const context=vm.createContext({document:{getElementById:el,body:el('body'),documentElement:{},addEventListener(){}},location:{pathname},navigator:{},window:native?{webkit:{messageHandlers:{khelbox:{postMessage:v=>commands.push(v)}}}}:{khelboxTouchOnly:touchOnly},performance:{now:()=>100},devicePixelRatio:1,requestAnimationFrame:f=>callbacks.push(f),cancelAnimationFrame(){},localStorage:{getItem(){return 0},setItem(){}},console});
 const engine=readFileSync(new URL('../web/engine.js',import.meta.url),'utf8').replaceAll('export ','');
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 vm.runInContext(engine+'\n'+app,context);return {el,commands,context,render:t=>callbacks.shift()(t)};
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
