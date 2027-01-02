// Guided Mobility, Balance and Breathing activities.
// Front-view 2D landmark heuristics only: they estimate visible shapes, never
// joint loading, pain, balance quality or safe range of motion. Every
// movement can be skipped, done with support, or followed without a camera.
// The build concatenates this file after yoga-engine.js, so yogaAssess is a
// shared global there; the import below is for Node tests and is stripped
// from the packaged bundle by scripts/build.mjs.
import {yogaAssess} from './yoga-engine.js';

const wMean=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const WELLNESS_JOINTS=[11,12,13,14,15,16,23,24,25,26,27,28];

// Shared front-view framing. Returns aspect-corrected points and body
// proportions, or null when the person is not reliably in frame.
export function wellnessFrame(points,aspect=4/3){
 if(!Number.isFinite(aspect)||aspect<=0)aspect=4/3;
 if(!WELLNESS_JOINTS.every(i=>{const p=points?.[i];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55&&p.x>.015&&p.x<.985&&p.y>.015&&p.y<.985}))return null;
 const p=points.map(j=>j?{x:j.x*aspect,y:j.y}:j);
 const sh=wMean(p[11],p[12]),hip=wMean(p[23],p[24]),ank=wMean(p[27],p[28]);
 const height=ank.y-sh.y,torso=hip.y-sh.y,width=Math.abs(p[11].x-p[12].x);
 if(height<.27||height>.92||torso<.08||width<torso*.35)return null;
 return {p,sh,hip,ank,height,torso,width,stance:Math.abs(p[27].x-p[28].x)/height};
}
const notVisible=cue=>({visible:false,matched:false,home:false,active:false,cue});
const FRAME_CUE='Step back until shoulders, hands, knees and ankles are all visible.';

function sideBendAssess(side){
 return (points,aspect)=>{
  const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
  const dir=side==='left'?-1:1;
  const shift=(f.sh.x-f.hip.x)*dir/f.torso;
  const tilt=(f.p[11].y-f.p[12].y)*dir/f.torso;
  const matched=shift>.16&&tilt>-.05;
  return {visible:true,matched,cue:matched?'Lovely. Breathe here, and only go as far as comfortable.':
   'Slide one hand gently down your thigh and lean toward screen '+side+', or stay upright.'};
 };
}
function treeAssess(side){
 // Screen-left tree: the screen-right foot lifts. Wobble is expected and
 // never punished; only a lifted foot and a roughly upright torso count.
 return (points,aspect)=>{
  const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
  const lift=side==='left'?28:27,stand=side==='left'?27:28;
  const footUp=f.p[lift].y<f.p[stand].y-f.torso*.3;
  const nearBody=Math.abs(f.p[lift].x-f.hip.x)<f.torso*.85;
  const upright=Math.abs(f.sh.x-f.hip.x)<f.torso*.5;
  const matched=footUp&&nearBody&&upright;
  return {visible:true,matched,cue:matched?'Steady enough. Wobbling is part of balance practice.':
   !footUp?'Rest your toes on the floor like a kickstand, or lift the foot to your calf. Hold a chair or wall.':
   'Bring the lifted foot toward your standing leg, using support whenever you like.'};
 };
}
function singleLegAssess(side){
 return (points,aspect)=>{
  const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
  const lift=side==='left'?28:27,stand=side==='left'?27:28;
  const footUp=f.p[lift].y<f.p[stand].y-f.torso*.32;
  const upright=Math.abs(f.sh.x-f.hip.x)<f.torso*.5;
  const matched=footUp&&upright;
  return {visible:true,matched,cue:matched?'Good. Keep a hand near support and breathe.':
   'Lift one foot just off the floor, toe taps down whenever you need. Hold support freely.'};
 };
}
function heelToToeAssess(points,aspect){
 const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
 const close=f.stance<.16,upright=Math.abs(f.sh.x-f.hip.x)<f.torso*.4;
 const matched=close&&upright;
 return {visible:true,matched,cue:matched?'Nice and steady. Keep support within reach.':
  'Place one foot in front of the other, heel near toes, beside a wall or chair.'};
}
// Repetition movements report home/active (and side where it alternates).
function calfRaiseAssess(points,aspect){
 const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
 // Absolute ankle height in the frame. Heels lifting raises the ankles
 // even though the whole body rises too; the engine calibrates a personal
 // baseline during the intro, so camera placement does not matter.
 const metric=f.ank.y;
 const kneesLong=[25,26].every(i=>f.p[i].y>f.hip.y+f.torso*.55);
 return {visible:true,metric,cue:kneesLong?'':'Keep your knees comfortably long, not locked.'};
}
function marchingAssess(points,aspect){
 const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
 const legs=[25,26].map(i=>(f.p[i].y-f.hip.y)/f.torso);
 const lifted=legs[0]<legs[1]?0:1;
 return {visible:true,home:Math.min(...legs)>.52,active:Math.min(...legs)<.36,
  side:lifted===0?'left':'right',cue:'March gently, lifting each knee only as high as comfortable.'};
}
function weightShiftAssess(points,aspect){
 const f=wellnessFrame(points,aspect);if(!f)return notVisible(FRAME_CUE);
 const offset=(f.hip.x-f.ank.x)/f.torso;
 return {visible:true,home:Math.abs(offset)<.14,active:Math.abs(offset)>.3,
  side:offset<0?'left':'right',cue:'Shift your weight slowly toward one foot, then back to center.'};
}

export const MOBILITY_MOVEMENTS={
 reach:{name:'Overhead reach',kind:'hold',guide:{pose:'reach'},
  cue:'Reach both arms upward within a comfortable range. Keep your shoulders soft.',
  breath:'Inhale gently as you reach, if comfortable.',assess:(p,a)=>yogaAssess(p,'reach',a)},
 cactus:{name:'Cactus chest opener',kind:'hold',guide:{pose:'cactus'},
  cue:'Float your elbows outward and bend them gently, opening your chest. Palms forward if comfortable.',
  breath:'Soften your shoulders as you exhale.',assess:(p,a)=>yogaAssess(p,'cactus',a)},
 sideBendLeft:{name:'Side bend · screen left',kind:'hold',guide:{pose:'mountain',virtual:'sideBendLeft'},
  cue:'Slide your left hand down your thigh and reach the other arm over, only as far as comfortable. A chair beside you is welcome.',
  breath:'Breathe into the long side of your body.',assess:sideBendAssess('left')},
 sideBendRight:{name:'Side bend · screen right',kind:'hold',guide:{pose:'mountain',virtual:'sideBendRight'},
  cue:'Come back to center, then slide your right hand down your thigh and lean gently the other way.',
  breath:'Keep breathing slowly and easily.',assess:sideBendAssess('right')},
 fold:{name:'Standing forward fold',kind:'hold',guide:{pose:'fold'},
  cue:'Hinge at your hips with soft knees. Hands may rest on your thighs or a chair. Rise slowly when you finish.',
  breath:'Exhale gently as you fold, if comfortable.',assess:(p,a)=>yogaAssess(p,'fold',a)},
 calfRaises:{name:'Calf raises',kind:'reps',guide:{pose:'mountain',virtual:'calfRaise'},calibrate:{home:.006,active:.016},
  cue:'Rise slowly onto the balls of your feet, then lower with control. Hold a chair or wall for balance.',
  breath:'Breathe out as you rise, in as you lower, if that feels natural.',assess:calfRaiseAssess},
 marching:{name:'Gentle marching',kind:'reps',guide:{pose:'mountain',virtual:'march'},alternate:true,
  cue:'March in place at an easy pace, lifting each knee only as high as comfortable. Swing your arms gently if you like.',
  breath:'Let your breathing find its own rhythm.',assess:marchingAssess}
};
export const MOBILITY_SESSIONS=[
 {id:'daily',name:'Daily mobility',description:'Reach, open, bend, fold and wake up your legs',
  steps:[['reach',20],['cactus',20],['sideBendLeft',20],['sideBendRight',20],['fold',20],['calfRaises',10],['marching',12]]},
 {id:'desk',name:'Desk break',description:'A short reset for shoulders, sides and legs',
  steps:[['cactus',15],['sideBendLeft',15],['sideBendRight',15],['reach',15],['marching',8]]},
 {id:'wake',name:'Morning wake-up',description:'Gentle marching and lengthening to start the day',
  steps:[['marching',12],['reach',20],['calfRaises',10],['cactus',20],['fold',20]]}
];
export const BALANCE_MOVEMENTS={
 weightShifts:{name:'Weight shifts',kind:'reps',guide:{pose:'mountain',virtual:'weightShift'},alternate:true,
  cue:'Stand with feet hip-width apart, near a wall or chair. Shift your weight slowly to one foot, back to center, then the other.',
  breath:'Move slowly enough to breathe easily throughout.',assess:weightShiftAssess},
 heelToToe:{name:'Heel-to-toe stand',kind:'hold',guide:{pose:'mountain',virtual:'heelToToe'},
  cue:'Place one foot directly in front of the other, heel near toes, beside a wall or chair. Hold support as much as you like.',
  breath:'Fix your gaze on something still and breathe.',assess:heelToToeAssess},
 singleLegLeft:{name:'Single-leg stand · screen left',kind:'hold',guide:{pose:'mountain',virtual:'singleLegLeft'},
  cue:'Shift onto your screen-left leg and lift the other foot just off the floor. Toe taps down whenever you need.',
  breath:'Breathe steadily; wobbling is normal.',assess:singleLegAssess('left')},
 singleLegRight:{name:'Single-leg stand · screen right',kind:'hold',guide:{pose:'mountain',virtual:'singleLegRight'},
  cue:'Shift onto your screen-right leg and lift the other foot just off the floor. Keep support within reach.',
  breath:'Breathe steadily; wobbling is normal.',assess:singleLegAssess('right')},
 treeLeft:{name:'Tree pose · screen left',kind:'hold',guide:{pose:'prayer',virtual:'treeLeft'},
  cue:'Stand on your screen-left leg. Rest the other foot against your calf or inner thigh — never on the knee — or keep toes on the floor like a kickstand.',
  breath:'Grow tall as you inhale, soften as you exhale.',assess:treeAssess('left')},
 treeRight:{name:'Tree pose · screen right',kind:'hold',guide:{pose:'prayer',virtual:'treeRight'},
  cue:'Stand on your screen-right leg. Rest the other foot against your calf or inner thigh, or keep toes down for support.',
  breath:'Grow tall as you inhale, soften as you exhale.',assess:treeAssess('right')}
};
export const BALANCE_SESSIONS=[
 {id:'steady',name:'Steady start',description:'Weight shifts and supported standing balance',
  steps:[['weightShifts',8],['heelToToe',20],['singleLegLeft',15],['singleLegRight',15],['treeLeft',15],['treeRight',15]]},
 {id:'builder',name:'Balance builder',description:'Longer holds on each leg, at your pace',
  steps:[['weightShifts',10],['singleLegLeft',25],['singleLegRight',25],['treeLeft',25],['treeRight',25],['heelToToe',25]]}
];

// One sequence engine for hold and repetition movements. Camera mode waits
// for framing, then times holds and counts home→active→home repetitions;
// follow-along mode uses the same clock with an estimated rep pace and
// records no form assessment. Nothing here scores or ranks the person.
export const WELLNESS_INTRO_SECONDS=4;
export const WELLNESS_REP_SECONDS=2.4;
export const WELLNESS_REP_CAP_SECONDS=60;
export function wellnessStart(session,movements){
 return {session,movements,index:0,phase:'intro',elapsed:0,reps:0,repPhase:'home',
  lastSide:null,matched:0,visible:0,results:[],paused:false,stable:0,hold:0,
  baseline:null,baselineSamples:0};
}
function wellnessAdvance(s,skipped=false){
 const [id]=s.session.steps[s.index];
 const results=[...s.results,{movement:id,reps:s.reps,matched:s.matched,visible:s.visible,skipped}];
 const index=s.index+1;
 return {...s,index,results,phase:index>=s.session.steps.length?'done':'intro',elapsed:0,
  reps:0,repPhase:'home',lastSide:null,matched:0,visible:0,stable:0,hold:0,
  baseline:null,baselineSamples:0};
}
export function wellnessSkip(s){return !s||s.phase==='done'?s:wellnessAdvance(s,true);}
export function wellnessStep(s,dt,assessment,practice=false){
 if(!s||s.paused||s.phase==='done')return s;
 dt=Math.max(0,Math.min(.25,dt));
 const [id,target]=s.session.steps[s.index];
 const movement=s.movements[id];
 if(s.phase==='intro'){
  const elapsed=Math.min(WELLNESS_INTRO_SECONDS,s.elapsed+dt);
  const stable=assessment?.visible||practice?s.stable+dt:0;
  let {baseline,baselineSamples}=s;
  if(movement.calibrate&&assessment?.visible&&Number.isFinite(assessment.metric)){
   baselineSamples++;
   baseline=baseline===null?assessment.metric:baseline+(assessment.metric-baseline)/baselineSamples;
  }
  return elapsed>=WELLNESS_INTRO_SECONDS&&stable>=.7
   ?{...s,phase:'active',elapsed:0,stable:0,baseline,baselineSamples}
   :{...s,elapsed,stable,baseline,baselineSamples};
 }
 const elapsed=s.elapsed+dt;
 if(movement.kind==='hold'){
  if(!practice&&!assessment?.visible)return {...s,stable:0};
  const stable=assessment?.matched?s.stable+dt:0;
  const next={...s,elapsed,stable,visible:s.visible+(practice?0:dt),
   matched:s.matched+(!practice&&stable>=.6?dt:0)};
  return elapsed>=target?wellnessAdvance(next):next;
 }
 // Repetitions.
 if(practice){
  const next={...s,elapsed,reps:Math.min(target,Math.floor(elapsed/WELLNESS_REP_SECONDS))};
  return elapsed>=target*WELLNESS_REP_SECONDS?wellnessAdvance({...next,reps:target}):next;
 }
 if(!assessment?.visible)return {...s,elapsed,hold:0};
 let {home,active,side}=assessment;
 if(movement.calibrate){
  if(s.baseline===null)return {...s,elapsed};
  home=assessment.metric>s.baseline-movement.calibrate.home;
  active=assessment.metric<s.baseline-movement.calibrate.active;
 }
 const wrongSide=movement.alternate&&s.repPhase==='active'&&active&&s.lastSide!==null&&side===s.lastSide;
 const matched=s.repPhase==='home'?home:active&&!wrongSide;
 const hold=matched?s.hold+dt:0;
 const next={...s,elapsed,hold,visible:s.visible+dt};
 if(elapsed>=WELLNESS_REP_CAP_SECONDS)return wellnessAdvance(next);
 if(hold<.12)return next;
 next.hold=0;
 if(s.repPhase==='home'){next.repPhase='active';return next;}
 next.repPhase='home';next.reps=s.reps+1;next.lastSide=side??s.lastSide;
 return next.reps>=target?wellnessAdvance(next):next;
}

// Paced breathing. Holds are always optional: with includeHolds off, pause
// phases become quiet normal breathing, and the session can end any time.
export const BREATHING_PATTERNS=[
 {id:'coherent',name:'Coherent breathing',description:'Even inhale and exhale, about six breaths a minute',
  phases:[['Breathe in',5,'in'],['Breathe out',5,'out']]},
 {id:'relax',name:'Relaxing breath',description:'A longer exhale to help you unwind',
  phases:[['Breathe in',4,'in'],['Pause',4,'hold'],['Breathe out',6,'out']]},
 {id:'box',name:'Box breathing',description:'Four equal sides: in, pause, out, rest',
  phases:[['Breathe in',4,'in'],['Pause',4,'hold'],['Breathe out',4,'out'],['Rest',4,'hold']]}
];
export const BREATHING_LENGTHS=[1,3,5];
export function breathingStart(pattern,minutes,includeHolds=true){
 const phases=pattern.phases.map(([label,seconds,kind])=>
  kind==='hold'&&!includeHolds?['Breathe normally',seconds,'rest']:[label,seconds,kind]);
 return {pattern,minutes,phases,totalSeconds:minutes*60,elapsed:0,phaseIndex:0,
  phaseElapsed:0,cycles:0,paused:false,done:false};
}
export function breathingLevel(s){
 // 0 = lungs comfortably empty, 1 = comfortably full; smooth for the pacer
 // and the instructor's chest. Rest phases drift toward a natural middle.
 const [,seconds,kind]=s.phases[s.phaseIndex];
 const t=Math.min(1,s.phaseElapsed/seconds),ease=t*t*(3-2*t);
 if(kind==='in')return ease;
 if(kind==='out')return 1-ease;
 if(kind==='hold')return s.phaseIndex===0?0:(s.phases[s.phaseIndex-1][2]==='in'?1:0);
 return .35+.15*Math.sin(s.elapsed*Math.PI/2.5);
}
export function breathingStep(s,dt){
 if(!s||s.paused||s.done)return s;
 dt=Math.max(0,Math.min(.25,dt));
 let {elapsed,phaseIndex,phaseElapsed,cycles}=s;
 elapsed+=dt;phaseElapsed+=dt;
 while(phaseElapsed>=s.phases[phaseIndex][1]){
  phaseElapsed-=s.phases[phaseIndex][1];
  phaseIndex++;
  if(phaseIndex>=s.phases.length){phaseIndex=0;cycles++;}
 }
 return {...s,elapsed,phaseIndex,phaseElapsed,cycles,done:elapsed>=s.totalSeconds};
}
