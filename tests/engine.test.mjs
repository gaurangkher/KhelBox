import test from 'node:test';
import assert from 'node:assert/strict';
import {calibrate,hands,newRound,step} from '../android/app/src/main/assets/web/engine.js';
function fixture(){let p=Array.from({length:33},()=>({x:0,y:0,confidence:0}));for(const [i,x,y] of [[11,.4,.4],[12,.6,.4],[15,.15,.4],[16,.85,.4]])p[i]={x,y,confidence:.99};return p}
test('calibration accepts T pose and rejects uncertain landmarks',()=>{const p=fixture();assert.ok(calibrate(p));p[15].confidence=.1;assert.equal(calibrate(p),null)});
test('calibration rejects tucked arms',()=>{const p=fixture();p[15].x=.43;p[16].x=.57;assert.equal(calibrate(p),null)});
test('hands map to normalized playfield and omit occlusions',()=>{const p=fixture(),b=calibrate(p);assert.equal(hands(p,b).length,2);p[16].confidence=0;assert.equal(hands(p,b).length,1);assert.ok(hands(p,b)[0].x>=0)});
test('hold scores once and spawns new seed',()=>{let s=newRound(()=>.5);const pos=s.target;s=step(s,.07,[pos],()=>.95);assert.equal(s.score,0);s=step(s,.07,[pos],()=>.95);assert.equal(s.score,10);assert.notDeepEqual(s.target,pos);s=step(s,.15,[s.target],()=>.95);assert.equal(s.score,10)});
test('round stops at zero',()=>{let s={...newRound(),remaining:.04};s=step(s,.1,[]);assert.equal(s.remaining,0);assert.equal(s.playing,false)});
