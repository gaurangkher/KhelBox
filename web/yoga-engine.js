// Original standing-pose coaching; camera geometry only, not clinical assessment.
export const YOGA_JOINTS=[11,12,13,14,15,16,23,24,25,26,27,28];
export const YOGA_LINKS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
export const YOGA_POSES={
 mountain:{name:'Mountain',sanskrit:'Tadasana',cue:'Stand comfortably tall. Let your arms rest by your sides.',breath:'Breathe naturally, without holding your breath.'},
 cactus:{name:'Cactus arms',sanskrit:'Standing shoulder opener',cue:'Float your elbows outward and bend them gently, palms forward if comfortable.',breath:'Inhale comfortably; soften your shoulders as you exhale.'},
 star:{name:'Five-point star',sanskrit:'Standing wide stance',cue:'Step your feet apart comfortably and reach your arms sideways, below shoulder height if needed.',breath:'Take slow, easy breaths.'},
 warriorLeft:{name:'Warrior II · screen left',sanskrit:'Virabhadrasana II',cue:'Take a comfortable wide stance. Turn the foot toward screen left outward, bend that knee slightly and extend both arms.',breath:'Keep breathing. A shallow bend is enough.'},
 warriorRight:{name:'Warrior II · screen right',sanskrit:'Virabhadrasana II',cue:'Return to center, then turn the foot toward screen right outward. Bend that knee slightly and extend both arms.',breath:'Keep your effort gentle and steady.'},
 prayer:{name:'Prayer',sanskrit:'Pranamasana',cue:'Stand comfortably tall. Bring your palms together near your chest if comfortable, or rest your hands wherever they feel at ease.',breath:'Breathe naturally, without holding your breath.'},
 reach:{name:'Overhead reach',sanskrit:'Hasta Uttanasana',cue:'Reach both arms upward within a comfortable range. Keep your back neutral and your shoulders soft.',breath:'Inhale gently as you reach, if comfortable.'},
 fold:{name:'Standing forward fold',sanskrit:'Hasta Padasana',cue:'Hinge forward at your hips with soft knees. Go only as far as comfortable; hands may rest on your thighs, a chair, or hang loosely.',breath:'Exhale gently as you fold, if comfortable.'}
};
export const YOGA_SESSIONS=[
 {id:'reset',name:'Daily reset',description:'An easy standing introduction',steps:[['mountain',20],['cactus',20],['star',20],['mountain',20]]},
 {id:'morning',name:'Morning mobility',description:'Gentle shoulder and standing flow',steps:[['mountain',25],['cactus',25],['star',25],['mountain',20],['cactus',25],['star',25],['mountain',25]]},
 {id:'strength',name:'Standing foundations',description:'Explore both sides of Warrior II',steps:[['mountain',20],['star',25],['warriorLeft',20],['mountain',15],['warriorRight',20],['star',20],['mountain',25]]},
 {id:'wake',name:'Wake-up flow',description:'Reach, open and fold to start the day',steps:[['mountain',20],['reach',20],['prayer',20],['cactus',20],['reach',20],['fold',25],['mountain',20]]},
 {id:'evening',name:'Evening wind-down',description:'Slow holds to settle before rest',steps:[['prayer',30],['cactus',25],['fold',30],['mountain',25],['prayer',30]]}
];
const yMean=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export function yogaAngle(a,b,c){
 const ux=a.x-b.x,uy=a.y-b.y,vx=c.x-b.x,vy=c.y-b.y;
 const d=Math.hypot(ux,uy)*Math.hypot(vx,vy);
 return d>1e-6?Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/d)))*180/Math.PI:NaN;
}
export function yogaAssess(points,pose,aspect=4/3){
 if(!YOGA_POSES[pose])return {visible:false,matched:false,cue:'Choose a pose.'};
 if(!Number.isFinite(aspect)||aspect<=0)aspect=4/3;
 if(!YOGA_JOINTS.every(i=>{const p=points?.[i];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55&&p.x>.015&&p.x<.985&&p.y>.015&&p.y<.985}))return {visible:false,matched:false,cue:'Step back until shoulders, hands, knees and ankles are all visible.'};
 const p=points.map(j=>j?{x:j.x*aspect,y:j.y}:j);
 const sh=yMean(p[11],p[12]),hip=yMean(p[23],p[24]),ank=yMean(p[27],p[28]);
 const height=ank.y-sh.y,torso=hip.y-sh.y,width=Math.abs(p[11].x-p[12].x),leg=ank.y-hip.y;
 if(pose==='fold'){
  if(height<.14||leg<.15||width<leg*.16)return {visible:false,matched:false,cue:'Face the camera and stand far enough back for a full-body view.'};
 }else if(height<.27||height>.9||torso<.08||width<torso*.35)return {visible:false,matched:false,cue:'Face the camera and stand far enough back for a full-body view.'};
 const arms=[[11,13,15],[12,14,16]],legs=[[23,25,27],[24,26,28]];
 const armAngle=arms.map(([s,e,w])=>yogaAngle(p[s],p[e],p[w]));
 const knee=legs.map(([h,k,a])=>yogaAngle(p[h],p[k],p[a]));
 if([...armAngle,...knee].some(a=>!Number.isFinite(a)))return {visible:false,matched:false,cue:'Tracking is uncertain. Reposition yourself in the camera view.'};
 const checks=[];
 const check=(ok,cue)=>checks.push({ok,cue});
 if(pose!=='fold')check(Math.abs(sh.x-hip.x)<torso*.33,'Bring your torso gently toward upright.');
 check(Math.abs(p[11].y-p[12].y)<(pose==='fold'?leg:torso)*.35,'Let your shoulders settle toward the same height.');
 const stance=Math.abs(p[27].x-p[28].x)/height;
 if(pose==='mountain'){
  check(stance<.5,'Bring your feet a little closer, if comfortable.');
  check(arms.every(([s,e,w])=>p[w].y>p[s].y+torso*.5&&Math.abs(p[w].x-p[s].x)<height*.35),'Let your arms relax by your sides.');
  check(knee.every(a=>a>145),'Stand comfortably tall with soft knees.');
 }else if(pose==='cactus'){
  check(arms.every(([s,e,w])=>Math.abs(p[e].y-p[s].y)<torso*.55&&Math.abs(p[e].x-sh.x)>width*.6),'Float both elbows outward near shoulder level.');
  check(arms.every(([s,e,w],i)=>p[w].y<p[e].y-torso*.16&&armAngle[i]>55&&armAngle[i]<130),'Bend your elbows gently so your forearms point upward.');
 }else if(pose==='prayer'){
  check(stance<.5,'Bring your feet a little closer, if comfortable.');
  check(arms.every(([s,e,w])=>Math.abs(p[w].x-sh.x)<width*.55&&p[w].y>sh.y-torso*.25&&p[w].y<hip.y+torso*.15),'Bring your hands together near your chest, if comfortable.');
  check(armAngle.every(a=>a<125),'Let your elbows soften and point gently outward or down.');
 }else if(pose==='reach'){
  check(stance<.55,'Bring your feet a little closer, if comfortable.');
  check(arms.every(([s,e,w],i)=>p[w].y<p[s].y-torso*.45&&armAngle[i]>125),'Reach both arms upward only as far as comfortable.');
  check(knee.every(a=>a>140),'Stand comfortably tall with soft knees.');
 }else if(pose==='fold'){
  check(stance<.6,'Bring your feet a little closer, if comfortable.');
  check(sh.y>hip.y-leg*.12,'Hinge gently at your hips, only as far as comfortable.');
  check(arms.every(([s,e,w],i)=>p[w].y>p[25+i].y-leg*.18),'Let your arms hang loosely or rest your hands on support.');
  check(knee.every(a=>a>115),'Keep your knees soft; bend them more or use support if needed.');
 }else{
  check(stance>.48,'Widen your stance only as far as comfortable.');
  check(arms.every(([s,e,w],i)=>Math.abs(p[w].y-p[s].y)<torso*.65&&Math.abs(p[w].x-sh.x)>width*.8&&armAngle[i]>135),'Reach both arms outward; lower them or skip if needed.');
  if(pose==='star')check(knee.every(a=>a>145),'Keep both legs comfortably long, without locking your knees.');
  else{
   const target=(p[27].x<p[28].x)===(pose==='warriorLeft')?0:1;
   check(knee[target]>95&&knee[target]<166,'Try a small bend in the knee toward '+(pose==='warriorLeft'?'screen left':'screen right')+', or skip.');
   check(knee[1-target]>140,'Let the other leg stay comfortably long.');
  }
 }
 const failed=checks.find(c=>!c.ok);
 return {visible:true,matched:!failed,cue:failed?.cue||'Looking steady. Stay comfortable and keep breathing.',passed:checks.filter(c=>c.ok).length,total:checks.length};
}
export function yogaReference(pose){
 const q={0:[.5,.13],11:[.57,.25],12:[.43,.25],13:[.59,.42],14:[.41,.42],15:[.60,.57],16:[.40,.57],23:[.55,.52],24:[.45,.52],25:[.55,.72],26:[.45,.72],27:[.56,.92],28:[.44,.92]};
 if(pose==='cactus')Object.assign(q,{13:[.76,.26],14:[.24,.26],15:[.76,.10],16:[.24,.10]});
 if(['star','warriorLeft','warriorRight'].includes(pose))Object.assign(q,{13:[.75,.25],14:[.25,.25],15:[.91,.25],16:[.09,.25],25:[.68,.72],26:[.32,.72],27:[.83,.92],28:[.17,.92]});
 if(pose==='warriorLeft')Object.assign(q,{24:[.43,.54],26:[.19,.69],28:[.17,.92]});
 if(pose==='warriorRight')Object.assign(q,{23:[.57,.54],25:[.81,.69],27:[.83,.92]});
 if(pose==='prayer')Object.assign(q,{13:[.68,.44],14:[.32,.44],15:[.515,.36],16:[.485,.36]});
 if(pose==='reach')Object.assign(q,{13:[.60,.10],14:[.40,.10],15:[.575,.03],16:[.425,.03]});
 if(pose==='fold')Object.assign(q,{0:[.5,.70],11:[.56,.60],12:[.44,.60],13:[.58,.78],14:[.42,.78],15:[.57,.92],16:[.43,.92],25:[.58,.71],26:[.42,.71]});
 return q;
}
export function yogaStart(session){return {session,index:0,phase:'intro',elapsed:0,matched:0,visible:0,results:[],paused:false,stable:0};}
function yogaAdvance(s,skipped=false){
 const results=[...s.results,{pose:s.session.steps[s.index][0],matched:s.matched,visible:s.visible,skipped}];
 const index=s.index+1;
 return {...s,index,results,phase:index>=s.session.steps.length?'done':'intro',elapsed:0,matched:0,visible:0,stable:0};
}
export function yogaSkip(s){return !s||s.phase==='done'?s:yogaAdvance(s,true);}
export function yogaStep(s,dt,assessment,practice=false){
 if(!s||s.paused||s.phase==='done')return s;
 dt=Math.max(0,Math.min(.25,dt));
 if(s.phase==='intro'){
  // Four seconds to listen and move into position, then wait for full framing.
  const elapsed=Math.min(4,s.elapsed+dt);
  const stable=assessment?.visible||practice?s.stable+dt:0;
  return elapsed>=4&&stable>=.7?{...s,phase:'hold',elapsed:0,stable:0}:{...s,elapsed,stable};
 }
 if(!practice&&!assessment?.visible)return {...s,stable:0};
 const stable=assessment?.matched?s.stable+dt:0;
 const elapsed=s.elapsed+dt;
 const next={...s,elapsed,stable,visible:s.visible+(practice?0:dt),matched:s.matched+(!practice&&stable>=.6?dt:0)};
 return elapsed>=s.session.steps[s.index][1]?yogaAdvance(next):next;
}
