// Side-profile, aspect-corrected 2D heuristics for a modified Surya Namaskar.
// No depth, ground-contact, load, pain, breath or anatomical lead-leg inference.
export const SUN_POSES={
 prayer:{name:'Prayer pose',sanskrit:'Pranamasana',cue:'Stand comfortably tall. Bring your palms together near your chest if comfortable.',breath:'Breathe naturally.'},
 reach:{name:'Raised arms',sanskrit:'Hasta Uttanasana',cue:'Reach your arms upward within a comfortable range. Keep your back neutral.',breath:'Inhale gently if comfortable.'},
 fold:{name:'Forward fold',sanskrit:'Hasta Padasana',cue:'Hinge forward at your hips with soft knees. Go only as far as comfortable; hands may rest on your thighs or support.',breath:'Exhale gently if comfortable.'},
 lunge:{name:'Low lunge',sanskrit:'Ashwa Sanchalanasana',cue:'Step one foot back into a comfortable lunge, using a stable support if needed. Keep the movement gentle.',breath:'Breathe naturally.'},
 plank:{name:'Plank',sanskrit:'Dandasana',cue:'If comfortable, step back to a supported plank. You may lower your knees or use the manual continue option.',breath:'Keep breathing at your own pace.'},
 tabletop:{name:'Knees-down tabletop',sanskrit:'Modified lowering',cue:'Bring your knees down under your hips and hands under your shoulders. Rest here instead of the traditional eight-point lowering.',breath:'Breathe naturally.'},
 cobra:{name:'Low cobra',sanskrit:'Bhujangasana',cue:'If comfortable, lower gently to your front and lift your chest only a little. Keep your elbows soft. Skip if this does not suit you.',breath:'Inhale gently if comfortable.'},
 dog:{name:'Downward-facing dog',sanskrit:'Adho Mukha Svanasana',cue:'From hands and knees, lift your hips only as comfortable. Keep knees softly bent; you may stay in tabletop and continue manually.',breath:'Breathe naturally.'}
};
export const SUN_ORDER=['prayer','reach','fold','lunge','plank','tabletop','cobra','dog','lunge','fold','reach','prayer'];
export const SUN_ROUNDS=[1,2,4];
export function sunSequence(rounds=1){
 const n=SUN_ROUNDS.includes(rounds)?rounds:1, result=[];
 // Rounds share the closing/opening prayer; the lead leg alternates each round.
 for(let r=1;r<=n;r++)SUN_ORDER.forEach((pose,i)=>{if(r>1&&i===0)return;result.push({pose,round:r,step:i+1,lead:pose==='lunge'?(r%2===1?'right':'left'):null})});
 return result;
}
// Reference diagrams, not clinical target coordinates. Coordinates in a 1.12:1 frame.
const SUN_REF={
 prayer:[[.48,.26],[.44,.43],[.57,.38],[.48,.52],[.48,.72],[.48,.92]],
 reach:[[.48,.26],[.49,.14],[.50,.045],[.48,.52],[.48,.72],[.48,.92]],
 fold:[[.65,.64],[.65,.76],[.62,.86],[.46,.48],[.46,.70],[.47,.92]],
 lunge:[[.59,.38],[.63,.59],[.65,.80],[.48,.61],[.69,.70],[.70,.92]],
 plank:[[.73,.47],[.72,.65],[.73,.88],[.50,.55],[.32,.64],[.13,.72]],
 tabletop:[[.72,.48],[.72,.67],[.72,.88],[.45,.48],[.45,.87],[.24,.87]],
 cobra:[[.69,.56],[.59,.71],[.73,.86],[.47,.83],[.28,.85],[.12,.85]],
 dog:[[.68,.58],[.75,.70],[.83,.87],[.49,.27],[.31,.59],[.19,.87]]
};
export function sunReference(pose){
 const data=SUN_REF[pose];if(!data)return null;
 const [s,e,w,h,k,a]=data,ref={0:[s[0]+.055,Math.max(.025,s[1]-.075)]};
 [11,13,15,23,25,27].forEach((i,j)=>ref[i]=data[j]);
 [12,14,16,24,26,28].forEach((i,j)=>ref[i]=[data[j][0]-.013,data[j][1]+.005]);
 if(pose==='lunge'){ref[26]=[.28,.77];ref[28]=[.14,.92]}
 return ref;
}
const sunAngle=(a,b,c)=>{
 const u=[a.x-b.x,a.y-b.y],v=[c.x-b.x,c.y-b.y],d=Math.hypot(...u)*Math.hypot(...v);
 return d>1e-6?Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/d)))*180/Math.PI:NaN;
};
export function sunFeatures(points,aspect){
 if(!Array.isArray(points)||!Number.isFinite(aspect)||aspect<=0||aspect>5)return null;
 const good=i=>{const p=points[i];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55&&p.x>.015&&p.x<.985&&p.y>.015&&p.y<.985};
 const p=i=>({x:points[i].x*aspect,y:points[i].y});
 const sides=[[11,13,15,23,25,27],[12,14,16,24,26,28]].filter(ids=>ids.every(good)).sort((a,b)=>b.reduce((n,i)=>n+points[i].confidence,0)-a.reduce((n,i)=>n+points[i].confidence,0));
 if(!sides.length)return null;
 const [S,E,W,H,K,A]=sides[0].map(p),t=Math.hypot(S.x-H.x,S.y-H.y);
 if(t<.085||t>.7)return null;
 if(good(11)&&good(12)&&good(23)&&good(24)&&Math.hypot(p(11).x-p(12).x,p(11).y-p(12).y)>.65*t&&Math.hypot(p(23).x-p(24).x,p(23).y-p(24).y)>.45*t)return null;
 const elbow=sunAngle(S,E,W),knee=sunAngle(H,K,A),hip=sunAngle(S,H,K),body=sunAngle(S,H,A);
 if(![elbow,knee,hip,body].every(Number.isFinite))return null;
 const twoLegs=[23,24,25,26,27,28].every(good);
 const kneeAngles=twoLegs?[sunAngle(p(23),p(25),p(27)),sunAngle(p(24),p(26),p(28))]:[knee];
 const span=twoLegs?Math.abs(p(27).x-p(28).x)/t:0;
 return {S,E,W,H,K,A,t,elbow,knee,hip,body,twoLegs,kneeAngles,span,
  upright:(H.y-S.y)/t>.72&&A.y-H.y>t*.65,
  wristUp:(S.y-W.y)/t,
  wristNearShoulder:Math.abs(W.x-S.x)/t,
  wristBelow:(W.y-S.y)/t,
  torsoSlope:Math.abs(H.y-S.y)/t,
  hipsHigh:(S.y-H.y)/t,
  ankleBelow:(A.y-H.y)/t,
  wristAnkle:Math.abs(W.y-A.y)/t
 };
}
export function sunMatch(features,pose){
 if(!features||!SUN_POSES[pose])return {visible:false,matched:false,cue:'Turn sideways to the camera; keep your full body and at least one side visible.'};
 const f=features,{S,W,H,K,A,t}=f;let ok=false,cue='Move gradually toward the example only if comfortable.';
 switch(pose){
  case 'prayer':ok=f.upright&&f.elbow<125&&f.wristBelow>-.3&&f.wristBelow<.85&&f.wristNearShoulder<.95&&f.span<1.3;cue='Stand comfortably tall with hands near your chest.';break;
  case 'reach':ok=f.upright&&f.wristUp>.45&&f.elbow>128&&f.span<1.3;cue='Reach upward only as far as comfortable.';break;
  case 'fold':ok=f.hipsHigh>.18&&f.ankleBelow>.9&&f.hip<115&&W.y>H.y&&f.span<1.3&&Math.abs(W.x-A.x)<t*1.25;cue='Hinge gently with soft knees, or continue without a check.';break;
  case 'lunge':ok=f.twoLegs&&f.span>1.35&&f.kneeAngles.some(a=>a>55&&a<150)&&f.kneeAngles.some(a=>a>125)&&S.y<H.y-.25*t&&f.ankleBelow>.45;cue=f.twoLegs?'Show a comfortable split stance and gentle knee bend.':'Both legs need to be visible for this check; continue manually if not.';break;
  case 'plank':ok=f.torsoSlope<.58&&f.body>149&&f.knee>140&&f.wristBelow>.65&&f.elbow>137&&f.wristNearShoulder<.6;cue='Use supported plank or continue manually with knees down.';break;
  case 'tabletop':ok=f.torsoSlope<.48&&f.hip>65&&f.hip<120&&f.knee>65&&f.knee<125&&Math.abs(K.x-H.x)<.5*t&&f.wristBelow>.65&&f.elbow>130&&f.wristNearShoulder<.5;cue='If comfortable, settle onto hands and knees, or continue manually.';break;
  case 'cobra':ok=(H.y-S.y)/t>.38&&(H.y-S.y)/t<.94&&Math.abs(A.y-H.y)<.45*t&&f.elbow<155&&f.wristBelow>.5&&f.wristNearShoulder<.8;cue='Keep the chest lift small and comfortable, or skip this step.';break;
  case 'dog':ok=f.hipsHigh>.35&&f.ankleBelow>1.0&&f.hip<120&&f.elbow>135&&f.wristAnkle<.45&&Math.abs(W.x-A.x)>t*1.5;cue='Lift hips only as comfortable; staying in tabletop is fine.';break;
 }
 return {visible:true,matched:ok,cue:ok?'Approximate shape detected. Stay comfortable.':cue};
}
export function sunAssess(points,pose,aspect){return sunMatch(sunFeatures(points,aspect),pose)}
export const SUN_STABLE_MS=900;
export const SUN_FOLLOW_SECONDS=12;
// Follow-along pace: seconds per step. Camera mode is always self-paced.
export const SUN_PACES=[
 {id:'gentle',name:'Gentle',seconds:16,description:'More time in every pose'},
 {id:'steady',name:'Steady',seconds:12,description:'A comfortable learning pace'},
 {id:'flowing',name:'Flowing',seconds:8,description:'Move with the breath, once familiar'}
];
export function sunStart(rounds=1,practice=false,now=0,paceSeconds=SUN_FOLLOW_SECONDS){
 const pace=SUN_PACES.some(p=>p.seconds===paceSeconds)?paceSeconds:SUN_FOLLOW_SECONDS;
 return {steps:sunSequence(rounds),index:0,results:[],done:false,paused:false,practice,pace,enteredAt:now,elapsed:0,lastSeq:null,lastAt:null,stableSince:null,samples:0,leftPrevious:true,assessment:{visible:false,matched:false,cue:''}}}
function sunAdvance(s,kind,now){
 const result={...s.steps[s.index],kind},index=s.index+1;
 return {...s,index,results:[...s.results,result],done:index===s.steps.length,enteredAt:now,elapsed:0,stableSince:null,samples:0,lastSeq:s.lastSeq,lastAt:null,leftPrevious:kind!=='detected',assessment:{visible:false,matched:false,cue:''}};
}
export function sunManual(s,kind,now){return !s||s.done||!['manual','skipped'].includes(kind)?s:sunAdvance(s,kind,now)}
export function sunPause(s,paused,now){return !s||s.done?s:{...s,paused,enteredAt:now,stableSince:null,samples:0,lastAt:null}}
export function sunStep(s,now,dt,sample){
 if(!s||s.done||s.paused)return s;
 if(s.practice){const next={...s,elapsed:s.elapsed+Math.min(.25,Math.max(0,dt))};return next.elapsed>=(s.pace??SUN_FOLLOW_SECONDS)?sunAdvance(next,'follow',now):next}
 const reset={...s,stableSince:null,samples:0,assessment:{visible:false,matched:false,cue:'Waiting for fresh motion tracking.'}};
 // Only independent, recent pose frames count. Duplicate hub polls or render ticks never accumulate evidence.
 if(!sample||!Number.isSafeInteger(sample.seq)||sample.seq<0||!Number.isFinite(sample.at)||sample.at>now+50||now-sample.at>500)return reset;
 if(s.lastSeq===sample.seq)return s.lastAt!==null&&now-s.lastAt<=350?s:reset;
 if(s.lastSeq!==null&&sample.seq<s.lastSeq)return reset;
 if(s.lastAt!==null&&sample.at<=s.lastAt)return reset;
 const features=sunFeatures(sample.points,sample.aspect),assessment=sunMatch(features,s.steps[s.index].pose);
 const previous=s.index>0?s.steps[s.index-1].pose:null;
 const leftPrevious=s.leftPrevious||(assessment.visible&&previous!==null&&!sunMatch(features,previous).matched);
 const eligible=assessment.visible&&assessment.matched&&leftPrevious&&now-s.enteredAt>=3500;
 const continuous=s.lastAt!==null&&sample.at-s.lastAt<=350;
 const stableSince=eligible?(continuous&&s.stableSince!==null?s.stableSince:sample.at):null;
 const samples=eligible?(continuous&&s.stableSince!==null?s.samples+1:1):0;
 const next={...s,lastSeq:sample.seq,lastAt:sample.at,stableSince,samples,leftPrevious,assessment};
 return stableSince!==null&&sample.at-stableSince>=SUN_STABLE_MS&&samples>=4?sunAdvance(next,'detected',now):next;
}
