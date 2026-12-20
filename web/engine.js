export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55;
export function calibrate(points){
  const [a,b,l,r]=[11,12,15,16].map(i=>points[i]);
  if(![a,b,l,r].every(valid))return null;
  const span=Math.abs(l.x-r.x),shoulder=Math.abs(a.x-b.x);
  if(shoulder<.04||span<.25||span<1.65*shoulder||Math.abs(l.y-r.y)>.18)return null;
  const x=(l.x+r.x)/2,y=(a.y+b.y)/2;
  return {left:x-span*.57,right:x+span*.57,top:y-span*.48,bottom:y+span*.58};
}
export function hands(points,cal){
  if(!cal)return [];
  return [15,16].map(i=>points[i]).filter(valid).map(p=>({x:clamp((p.x-cal.left)/(cal.right-cal.left),0,1),y:clamp((p.y-cal.top)/(cal.bottom-cal.top),0,1)}));
}
export function newRound(rng=Math.random){return {score:0,remaining:45,target:spawn(rng),hold:0,playing:true,latched:false}}
export function spawn(rng){return {x:.14+rng()*.72,y:.17+rng()*.66}}
export function step(s,dt,points,rng=Math.random,aspect=16/9){
 if(!s.playing)return s;
 const elapsed=clamp(dt,0,.15),remaining=Math.max(0,s.remaining-elapsed);
 if(remaining===0)return {...s,remaining,playing:false};
 const hit=points.some(p=>Math.hypot((p.x-s.target.x)*aspect,p.y-s.target.y)<.085);
 const hold=hit&&!s.latched?s.hold+elapsed:0;
 if(hold>=.12){let target=spawn(rng);for(let i=0;i<12&&Math.hypot(target.x-s.target.x,target.y-s.target.y)<.23;i++)target=spawn(rng);return {...s,score:s.score+10,target,hold:0,remaining,latched:true};}
 return {...s,remaining,hold,latched:s.latched&&hit};
}
