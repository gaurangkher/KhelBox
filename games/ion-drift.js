// Ion Drift • the last signal. SI units, +Z forward, +Y up.
const TAU=2*Math.PI, sin=Math.sin, cos=Math.cos;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rand=n=>Math.abs(sin(n*127.13+31.7)*43758.5453)%1;
const route=[
  [0,112,'Glass Pass'],[96,326,'Echo Station'],[-61,548,'The Scatter'],[-16,804,'Ark Gate']
];
const gateHeights=[13,17,11,19], ceiling=64, gear=.8;
const radio=['Lift off and fly through the blue relay.',
  'We hear voices. Follow the signal east to Echo Station.',
  'Survivors found. Cross the debris field to power their gate.',
  'The corridor is open. Lead the convoy through the gold gate.'];
const course=z=>{
  let x=0,start=0;
  for(const [end,limit] of route) {
    if(z<=limit)return x+(end-x)*clamp((z-start)/(limit-start),0,1);
    x=end;start=limit;
  }
  return x;
};
function ground(x,z) {
  const rim=Math.max(0,Math.abs(x-course(z))-32);
  const mountains=clamp((rim-50)/100,0,1)*(45+26*cos(x*.051+z*.038)+25*sin(x*.031-z*.07));
  return .52*sin(z*.079+x*.027)+.33*cos(x*.092-z*.044)+.13*sin(x*.16+z*.17)
    +Math.min(34,rim*.29)*(.83+.23*cos(z*.14)+.24*sin(x*.2))+mountains;
}
const rocks=[];
for(let i=0;i<104;i++) {
  const z=-50+i*9.2,side=i%2?1:-1;
  const x=course(z)+side*(24+rand(i)*39);
  rocks.push({x,z,r:3+rand(i+8)*7,tall:1+rand(i+22)*2.5,i});
}
for(const [z,dx,r] of [[62,13,4],[85,-16,6],[162,-15,6],[203,14,7],[266,-12,6],
  [365,22,5],[403,-15,6],[451,16,6],[497,-13,5],[604,14,7],[651,-13,8],[703,13,6],[749,-13,6]]) {
  rocks.push({x:course(z)+dx,z,r,tall:1.4,i:rocks.length});
}
const markers=[];
for(let z=18;z<800;z+=22) for(const sign of [-1,1]) {
  const x=course(z)+sign*10;
  if(rocks.every(o=>Math.hypot(x-o.x,z-o.z)>o.r+1))markers.push({x,z});
}

function initial() {
  return {x:0,z:0,y:ground(0,0)+gear,vx:0,vy:0,vz:0,yaw:0,omega:0,bank:0,pitch:0,
    altitude:null,climbing:false,
    t:0,step:0,hull:100,energy:100,flash:0,hit:0,lock:0,boost:false,power:0,
    message:radio[0],notice:4,clock:0,done:false,score:0};
}
function goal(s) {
  const [x,z,name]=route[Math.min(s.step,3)],dx=x-s.x,dz=z-s.z;
  const angle=Math.atan2(dx,dz)-s.yaw;
  const height=gateHeights[Math.min(s.step,3)],dy=height-s.y;
  return {name,height,dy,distance:Math.hypot(dx,dz,dy),angle:Math.atan2(sin(angle),cos(angle))};
}
function damage(s,speed) {
  if(speed<4||s.hit>0)return;
  s.hull=Math.max(0,s.hull-Math.min(40,Math.round(1.25*speed)));
  s.hit=.85;
  if(!s.hull)s.done=true;
}
function contact(s,nx,nz,overlap) {
  s.x+=nx*overlap;s.z+=nz*overlap;
  const v=s.vx*nx+s.vz*nz;
  if(v>=0)return;
  // Resolve the normal impulse and dissipate some tangential momentum.
  s.vx=(s.vx-1.42*v*nx)*.83;
  s.vz=(s.vz-1.42*v*nz)*.83;
  damage(s,-v);
}
function controls({drive={},pose}) {
  let {turn=0,walk=0,strafe=0,climb=0,boost=false}=drive;
  if(pose) {
    const a=pose.joints[11],b=pose.joints[12];
    if(!a||!b)return {turn:0,walk:0,strafe:0,climb:0,boost:false};
    const dx=(a.x+b.x)/2-.5,y=(a.y+b.y)/2;
    const hands=[15,16].filter(i=>pose.joints[i]?.y<y-.045).length;
    walk=y>.56?-1:hands?1:0;
    const high=[15,16].some(i=>pose.joints[i]?.y<y-.34);
    climb=y>.56?-1:high?1:0;
    turn=clamp(Math.sign(dx)*Math.max(0,Math.abs(dx)-.032)*11,-1,1);
    boost=hands===2;
  }
  return {turn,walk,strafe,climb:clamp(climb,-1,1),boost};
}

function flightDynamics(s,walk,climb,forward,h) {
  const floor=ground(s.x,s.z)+gear, gravity=6.4;
  // Initial throttle engages takeoff assist. Manual flight commands set a
  // climb rate and releasing the stick captures the new altitude.

  if(climb>0 || (climb<0 && s.altitude!==null)) {
    s.altitude=clamp(s.y+climb*6.5,floor,ceiling);
  } else if(s.climbing && s.altitude!==null) {
    s.altitude=clamp(s.y+s.vy*.16,floor,ceiling);
  }
  if(s.altitude===null && walk>0 && climb>=0)s.altitude=gateHeights[0];
  s.climbing=climb!==0;
  let lift=0;
  if(s.altitude!==null) {
    const target=clamp(s.altitude,floor,ceiling);
    const rate=clamp((target-s.y)*2,-13,14);
    const wings=.006*Math.max(0,forward)**2;
    // Vectoring fans trim the wing lift for level flight and vertical takeoff.
    const fans=clamp(gravity-wings+3.8*(rate-s.vy),-14,27);
    lift=wings+fans;
  }
  s.vy+=(lift-gravity)*h;
  s.y+=s.vy*h;
  if(s.y>=ceiling){s.y=ceiling;s.vy=Math.min(0,s.vy)}
  if(s.y<=floor){
    damage(s,-s.vy);
    s.vy=s.vy< -4?-s.vy*.25:0;
    s.y=floor;
    if(climb<=0 && s.altitude!==null && s.altitude<=floor+.1)s.altitude=null;
  }
}
function integrate(s,input,h) {
  s.t+=h;
  for(const key of ['notice','hit','flash','lock'])s[key]=Math.max(0,s[key]-h);
  const {turn,walk,strafe,boost,climb}=input;
  s.boost=!!boost && walk>0 && s.energy>0 && !s.lock;
  s.energy=clamp(s.energy+(s.boost?-28:11)*h,0,100);
  if(!s.energy)s.lock=2;
  s.omega+=(turn*1.64-s.omega)*7.2*h;
  s.yaw+=s.omega*h;
  const fx=sin(s.yaw),fz=cos(s.yaw);
  const v=s.vx*fx+s.vz*fz,side=s.vx*fz-s.vz*fx;
  const thrust=walk<0?(v>1?-26:-7):walk*(s.boost?36:15);
  const drag=.014*v*Math.abs(v)+v*(walk ? .12 : .84);
  const lateral=strafe*23-side*3.25;
  s.vx+=((thrust-drag)*fx+lateral*fz)*h;
  s.vz+=((thrust-drag)*fz-lateral*fx)*h;
  s.x+=s.vx*h;s.z+=s.vz*h;
  flightDynamics(s,walk,climb,v,h);
  for(const o of rocks) {
    if(Math.abs(s.z-o.z)>o.r+2)continue;
    const height=s.y-gear-ground(o.x,o.z);
    if(height>o.r*o.tall)continue;
    const dx=s.x-o.x,dz=s.z-o.z,d=Math.hypot(dx,dz);
    const radius=o.r*(1-.55*clamp(height/(o.r*o.tall),0,1)**2)+1.45;
    if(d<radius)contact(s,d?dx/d:1,d?dz/d:0,radius-d);
  }
  const edge=s.x-course(s.z);
  if(Math.abs(edge)>45)contact(s,-Math.sign(edge),0,Math.abs(edge)-45);
  if(s.z< -48)contact(s,0,1,-48-s.z);
  if(s.z>858)contact(s,0,-1,s.z-858);
  s.bank+=(clamp(s.omega*.23+strafe*.18,-.5,.5)-s.bank)*5.4*h;
  s.pitch+=(clamp(Math.atan2(s.vy,Math.max(22,v))*.75+thrust*.001,-.42,.42)-s.pitch)*6*h;
  s.power+=(Math.max(0,walk)-s.power)*6*h;
  if(s.done)return;
  if(goal(s).distance<(s.step===3?14:10.5)) {
    s.score+=s.step===3?500:250;s.step++;
    s.flash=1;s.hull=Math.min(100,s.hull+15);s.energy=100;s.lock=0;
    if(s.step===3)s.extraction=s.t;
    if(s.step===4) {
      s.done=true;
      s.score+=Math.round(s.hull+Math.max(0,180-s.t)*3);
    } else {
      s.notice=4;s.message=radio[s.step];
    }
  }
}

const blend=(a,b,t)=> {
  const mix=k=>Math.round(((a>>k)&255)*(1-t)+((b>>k)&255)*t);
  return mix(16)*65536+mix(8)*256+mix(0);
};
const mesh=faces=>({type:'mesh',x:0,y:0,faces});
const orb=(x,y,radius,color,glow=0)=>({type:'circle',x,y,radius,color,glow});
const label=(x,y,height,text,color='#f3fcff')=>({type:'label',x,y,height,text,color});

// Build a hard-surface racing hull in local space, nose toward positive Z.
function hull() {
  const parts=[];
  function plate(color,...v){parts.push([color,...v])}
  const white=0xe7e5df, silver=0x99abc5, edge=0x536581,black=0x141c31,carbon=0x26354c;
  const amber=0xff7829, gold=0xffb05c,ice=0x82faff;
  function shell(rows,colors) {
    for(let j=1;j<rows.length;j++)for(let i=0;i<rows[j].length;i++) {
      const k=(i+1)%rows[j].length;
      plate(colors[i%colors.length],rows[j-1][i],rows[j-1][k],rows[j][k],rows[j][i]);
    }
  }
  const frame=(x,y,z,w,h)=>[[x-w,y,z],[x-w*.57,y+h,z],[x+w*.57,y+h,z],[x+w,y,z],[x+w*.65,y-h,z],[x-w*.65,y-h,z]];
  shell([frame(0,-.12,-2.2,.87,.42),frame(0,0,-.6,1.27,.55),frame(0,0,1.74,.72,.32),frame(0,-.08,3.95,.09,.07)],
    [silver,white,white,edge,black,carbon]);
  plate(carbon,...frame(0,-.12,-2.21,.87,.42));
  shell([frame(0,.42,-.62,.72,.18),frame(0,.45,.48,.62,.47),frame(0,.32,1.36,.45,.28),frame(0,.21,2.15,.15,.015)],
    [0x234b6e,0x78d8f6,0x367292,carbon,black,0x254063]);
  plate(black,...frame(0,.42,-.64,.71,.2));
  for(let i=0;i<5;i++) {
    const z=-2.16+i*.28,y=.31+i*.045;
    plate(black,[-.52,y,z],[.52,y,z],[.52,y+.03,z+.2],[-.52,y+.03,z+.2]);
    plate(edge,[-.51,y+.025,z],[.51,y+.025,z],[.51,y+.03,z+.06],[-.51,y+.03,z+.06]);
  }
  for(const sign of [-1,1]) {
    const v=(x,y,z)=>[x*sign,y,z];
    // Swept delta wings with inset ceramic panels and warning stripes.
    plate(carbon,v(.54,.06,2.4),v(3.65,-.16,-1.95),v(3.46,-.1,-2.41),v(.68,.04,-1.55));
    plate(sign<0?silver:white,v(.68,.11,2.25),v(3.6,-.11,-1.95),v(2.68,-.02,-1.78),v(.78,.15,.51));
    plate(edge,v(.77,.14,.4),v(2.7,0,-1.86),v(2.34,.04,-2.02),v(.75,.23,-1.36));
    plate(amber,v(1.58,.09,.99),v(3.6,-.1,-1.96),v(3.17,-.06,-1.9),v(1.52,.14,.65));
    plate(ice,v(2.75,-.04,-1.94),v(3.61,-.13,-2.02),v(3.54,-.15,-2.15),v(2.73,-.06,-2.03));
    const x=1.51*sign;
    const pod=(z,w,h,dy=0)=>frame(x,dy,z,w,h);
    shell([pod(-2.52,.51,.46),pod(-2.22,.67,.57),pod(-1.55,.68,.59),pod(-.3,.58,.39),pod(1.38,.21,.18)],
      [sign<0?edge:silver,white,sign<0?white:silver,carbon,black,edge]);
    shell([pod(-2.25,.7,.6),pod(-1.86,.72,.62)], [0xe85317,amber,gold,0x99342c,black,0x963226]);
    shell([pod(-1.71,.7,.61),pod(-1.6,.69,.61)], [carbon,black,carbon,edge]);
    plate(black,...pod(-2.53,.54,.5));
    for(let i=0;i<4;i++) {
      const z=-1.5+i*.23,y=.605-i*.036;
      plate(carbon,v(1.24,y,z),v(1.78,y,z),v(1.78,y-.018,z+.13),v(1.24,y-.018,z+.13));
    }
    // Canted stabilizers.
    plate(sign<0?edge:white,v(1.92,.2,-1.88),v(2.46,1.48,-2.38),v(2.53,1.48,-2.02),v(1.93,.24,-.21));
    plate(amber,v(2.3,1.17,-2.27),v(2.46,1.5,-2.39),v(2.54,1.5,-2.02),v(2.39,1.17,-1.53));
    plate(black,v(1.94,.21,-1.9),v(2.46,1.48,-2.39),v(2.32,1,-1.34),v(2.04,.35,-1.14));
    plate(gold,v(.04,.1,3.91),v(.21,.27,2.29),v(.44,.26,2.21),v(.09,.04,3.94));
    // Nested exhaust nozzles.
    const ring=(r,z)=>Array.from({length:12},(_,i)=>[x+r*cos(i*TAU/12),r*sin(i*TAU/12),z]);
    shell([ring(.485,-2.51),ring(.46,-2.68),ring(.39,-2.73)],[carbon,edge,black,silver]);
    plate(black,...ring(.4,-2.74));plate(0x16cfff,...ring(.33,-2.755));plate(0xdbffff,...ring(.23,-2.77));
  }
  plate(amber,[-.63,.11,-2.25],[.63,.11,-2.25],[.53,.22,-2.25],[-.53,.22,-2.25]);
  return parts;
}
const racer=hull();
function drawFlight(s,view,menu=false) {
  const a=view.aspect, compact=a<1.15;
  const yaw=s.yaw,cy=cos(yaw),sy=sin(yaw);
  const speed=Math.hypot(s.vx,s.vy,s.vz),t=s.t;
  const agl=Math.max(0,s.y-ground(s.x,s.z)-gear);
  const airborne=menu?0:clamp(agl/18,0,1);
  const narrow=clamp((1-a)/.5,0,1);
  const d=menu?(compact?13+3*narrow:9.8):10.4+speed*.026+3.5*narrow+airborne*1.6;
  const lookDown=.078*airborne+.105*clamp((agl-18)/45,0,1)-s.pitch*.14;
  const eye=s.y+(menu?d*(compact ? .18 : .22):3.55+narrow*.85+lookDown*d*.82)+sin(t*1.8)*.042;
  const cx=menu?(compact ? .52 : .704):.5, horizon=menu?(compact ? .546 : .435):.411-lookDown;
  const focal=(menu?1.05:.97-speed*.0019)*Math.min(1,.5+a*.59);
  const camera=(x,y,z)=>{
    const u=x-s.x,v=z-s.z;
    return [u*cy-v*sy,y-eye,u*sy+v*cy+d];
  };
  const project=([x,y,z])=>[cx+x*focal/(a*z),horizon-y*focal/z];
  const out=[],terrain=[],solids=[],vehicle=[],lamps=[];
  const info={t,menu,yaw,cx,horizon,focal,speed,goal:goal(s),step:s.step,energy:s.energy,hull:s.hull,
    boost:s.boost,hit:s.hit,flash:s.flash,notice:s.notice,message:s.message,power:s.power,bank:s.bank,
    x:s.x,z:s.z,altitude:s.y,agl,vertical:s.vy,ceiling,route};
  // The compact scene is also the native TV renderer. Canvas enhances the sky
  // and instruments using the same camera and projected geometry.
  const stars=[];
  for(let i=0;i<95;i++) {
    const x=(rand(i)+10-yaw/TAU%1)%1,y=rand(i+12)*horizon,r=.001+rand(i+44)*.002;
    stars.push([0xa4d6ff,x-r/a,y,x,y-r,x+r/a,y,x,y+r]);
  }
  out.push({...mesh(stars),flight:info},orb(.76,.205,.14,'#58b6ee',.08),orb(.78,.186,.138,'#22274d'));
  const ridges=[];
  for(let layer=0;layer<3;layer++)for(let i=-16;i<17;i++) {
    const x=.5+i*.081,y=horizon-.035-rand(i+layer*100)*.121+.027*layer;
    ridges.push([[0xdb8290,0x864e79,0x513865][layer],x-.22,horizon+.04,x,y,x+.19,horizon+.04]);
  }
  out.push(mesh(ridges));
  info.start=out.length;
  function poly(list,color,pts,fog=true) {
    let depth=0;
    if(pts.every(p=>p[2]<.7))return;
    if(pts.some(p=>p[2]<.7)) {
      const clipped=[];
      for(let i=0;i<pts.length;i++) {
        const p=pts[i],q=pts[(i+1)%pts.length];
        if(p[2]>=.7)clipped.push(p);
        if((p[2]<.7)!==(q[2]<.7)){
          const f=(.7-p[2])/(q[2]-p[2]);
          clipped.push([p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1]),.7]);
        }
      }
      pts=clipped;
    }
    const face=[color];
    let l=1,r=0,b=0,top=1;
    for(const v of pts) {
      const [x,y]=project(v);
      l=Math.min(l,x);r=Math.max(r,x);top=Math.min(top,y);b=Math.max(b,y);
      face.push(x,y);depth+=v[2];
    }
    if(l>=1||r<=0||top>=1||b<=0||face.length<7)return;
    depth/=pts.length;
    if(fog)face[0]=blend(color,0xe48b9f,1-Math.exp(-Math.max(0,depth-10)/170));
    list.push([depth,face]);
  }
  const sorted=faces=>mesh(faces.sort((p,q)=>q[0]-p[0]).map(e=>e[1]));
  // Triangulate the same height field used by the suspension.
  const tile=7,xi=Math.round(s.x/tile),zi=Math.round(s.z/tile),rows=[];
  // Stretch the outer rows into the haze to keep a continuous view at altitude.
  const offset=n=>n+Math.sign(n)*Math.max(0,Math.abs(n)-14)**2*2;
  for(let j=-19;j<=19;j++) {
    const row=[];
    for(let i=-19;i<=19;i++) {
      const x=(xi+offset(i))*tile,z=(zi+offset(j))*tile;
      row.push(camera(x,ground(x,z),z));
    }
    rows.push(row);
  }
  for(let j=0;j<38;j++)for(let i=0;i<38;i++) {
    const p=rows[j][i],q=rows[j][i+1],u=rows[j+1][i+1],v=rows[j+1][i];
    if(i>4&&i<33&&j>4&&j<33&&(p[2]<-10||Math.abs(p[0])>p[2]*a/focal+14))continue;
    const n=(zi+j)*41+xi+i;
    const base=blend(0x251e3b,0x92516b,clamp(.18+(q[1]+u[1]-p[1]-v[1])*.14+rand(n)*.12,0,.88));
    poly(terrain,base,[p,q,u]);poly(terrain,blend(base,0x171c3e,.07+rand(n+7)*.14),[p,u,v]);
  }
  const haze=[];
  for(let i=0;i<28;i++){
    const y=horizon-.001+i*.008;
    haze.push([blend(0x5b416e,0xe48b9f,Math.sqrt(i/27)),0,y,1,y,1,y+.009,0,y+.009]);
  }
  out.push(mesh(haze),sorted(terrain));
  const groundDetail=[];
  for(let i=0;i<290;i++) {
    const x=(rand(i+502)*88-s.x%88+88)%88-44+s.x;
    const z=(rand(i+901)*88-s.z%88+88)%88-44+s.z;
    const pos=camera(x,ground(x,z)+.025,z);
    if(pos[2]<2||Math.abs(pos[0])>pos[2]*a)continue;
    const [u,v]=project(pos),r=(.02+rand(i+671)*.19)/pos[2];
    if(v>1.02)continue;
    groundDetail.push([i%3?0x47314e:0xa46070,u-r/a,v,u,v-r*.26,u+r/a,v,u+r*.56/a,v+r*.14]);
  }
  out.push(mesh(groundDetail));
  const lamp=(p,r,color,glow)=>{
    if(p[2]<1)return;
    const [x,y]=project(p);
    if(x>-.1&&x<1.1&&y>0&&y<1)lamps.push(orb(x,y,r*focal/p[2],color,glow*focal/p[2]));
  };
  function tower(x,z,r,h,kind,i) {
    const y=ground(x,z)-.5,p=camera(x,y,z);
    if(p[2]<.2||p[2]>275||Math.abs(p[0])>p[2]*a*.88+r*2)return;
    const count=kind?6:7;
    const ring=(height,width,offset)=>Array.from({length:count},(_,k)=>{
      const angle=k*TAU/count+i;
      const radius=width*r*(kind?1:.77+.33*rand(i*7+k));
      return camera(x+radius*cos(angle)+offset*r,y+height*h*(kind?1:.82+.26*rand(i*3+k)),z+radius*sin(angle));
    });
    const layers=kind?[ring(0,1,0),ring(.8,.62,0),ring(1,.73,0)]:
      [ring(-.1,1.15,0),ring(.54,.9,.06),ring(1,.43,.26)];
    const base=kind?[0x152039,0x31335b,0x57618b,0x232948,0x161731,0xb5747b]:
      [0x241c39,0x332140,0x55304b,0x342543,0x16182e,0x76405b,0x2a2140];
    for(let j=0;j<2;j++)for(let k=0;k<count;k++) {
      const m=(k+1)%count;
      const a=layers[j][k],b=layers[j][m],u=layers[j+1][k],v=layers[j+1][m];
      poly(solids,base[k],[a,b,v]);poly(solids,blend(base[k],j?0xff956d:0x090e28,j ? .12 : .37),[a,u,v]);
    }
    poly(solids,kind?0x86dffe:0xad606a,layers[2]);
    if(kind)lamp(camera(x,y+h,z),r*.46,'#4affff',r*2.4);
  }
  for(const o of rocks)tower(o.x,o.z,o.r,o.r*o.tall,0,o.i);
  for(const o of markers) {
    const p=camera(o.x,ground(o.x,o.z),o.z);
    if(p[2]<2||p[2]>105)continue;
    const high=[p[0],p[1]+1.85,p[2]];
    poly(solids,0x222139,[[p[0]-.18,p[1],p[2]],[p[0]+.18,p[1],p[2]],[p[0]+.18,high[1],p[2]],[p[0]-.18,high[1],p[2]]]);
    lamp(high,.16,'#ffb35a',.68);
  }
  for(const [index,[x,z]] of route.entries()) {
    const active=index===s.step,final=index===3;
    const height=gateHeights[index],rad=final?16:12;
    const center=camera(x,height,z);
    if(center[2]<-18||center[2]>225)continue;
    const angle=index===0?0:Math.atan2(x-route[index-1][0],z-route[index-1][1]);
    const pt=(theta,r,offset)=>camera(x+cos(theta)*r*cos(angle)+sin(angle)*offset,height+sin(theta)*r,z-cos(theta)*r*sin(angle)+cos(angle)*offset);
    const neon=active?(final?0xffb447:0x48ffff):0x546483;
    for(let i=0;i<48;i++) {
      const j=i*TAU/48,k=(i+.98)*TAU/48;
      const thick=i%6===0?2.5:1.72;
      for(const [r1,r2,d1,d2,color] of [[rad,rad,-1,1,0x3f4973],[rad+thick,rad+thick,-1,1,0x463959],
        [rad,rad+thick,-1,-1,i%6===0?0xb47a70:0x172641],[rad,rad+thick,1,1,0x352748],
        [rad+.18,rad+.56,-1.05,-1.05,neon],[rad+.18,rad+.56,1.05,1.05,neon]]) {
        poly(solids,color,[pt(j,r1,d1),pt(k,r1,d1),pt(k,r2,d2),pt(j,r2,d2)],color!==neon);
      }
      if(active&&i%3===0)lamp(pt(j,rad+.36,-1.08),.22,final?'#ffd672':'#60ffff',1.28);
    }
    for(const side of [-1,1])tower(x+side*19,z,2,11+index*5,1,index+1);
    if(active&&center[2]>3) {
      const [u,v]=project(center);
      const R=rad*focal/center[2];
      info.gate={x:u,y:v,r:R,final};
      lamp(center,.95,final?'#ffd664':'#64faff',4);
    }
  }
  // A pair of rescue shuttles climbs out of the canyon as the gate opens.
  if(s.step===3) {
    const elapsed=s.t-s.extraction;
    for(const sign of [-1,1]) {
      const z=548+elapsed*24+sign*7;
      if(z>840)continue;
      const x=course(z)+sign*(9+elapsed*.9),y=6+Math.min(18,elapsed*3)+sin(t+sign);
      const local=(u,v,w)=>camera(x+u,y+v,z+w);
      const nose=local(0,.3,6),top=local(0,1.5,-1),tail=local(0,0,-3);
      for(const k of [-1,1]){
        const wing=local(k*5,.25,-3),side=local(k*1.6,0,-2.6);
        poly(solids,0xa7aaca,[nose,top,side]);
        poly(solids,0x382d50,[tail,side,top]);
        poly(solids,0xe89f85,[nose,wing,side]);
        lamp(local(k*1.35,.31,-3),.5,'#7bfaff',2.35);
      }
    }
  }
  out.push(sorted(solids),...lamps);
  const side=menu?-.84:0,rotation=side-s.omega*.055;
  const bank=menu?-.13:s.bank;
  const transform=([x,y,z])=>{
    const u=cos(bank)*x+sin(bank)*y,v=cos(bank)*y-sin(bank)*x;
    const up=v*cos(s.pitch)+z*sin(s.pitch),forward=z*cos(s.pitch)-v*sin(s.pitch);
    return [u*cos(rotation)+forward*sin(rotation),s.y-eye+up,d+forward*cos(rotation)-u*sin(rotation)];
  };
  const [sx,sy0]=project([0,ground(s.x,s.z)-eye,d]);
  out.push({type:'ellipse',x:sx,y:sy0,width:5.7*focal/d,height:1.08*focal/d,rotation:0,color:'#17162d',shadow:true});
  for(const [color,...v] of racer)poly(vehicle,color,v.map(transform),false);
  out.push(sorted(vehicle));
  info.engines=[];
  for(const sign of [-1,1]) {
    const p=transform([sign*1.51,0,-2.8]);
    const [x,y]=project(p);
    const r=.235*focal/p[2];
    const length=menu?1.55:s.boost?3.1:.35+s.power*1.35;
    const end=project(transform([sign*1.51,0,-2.8-length]));
    info.engines.push({x,y,r,end});
    out.push(orb(x,y,r,'#caffff',2*r));
  }
  info.end=out.length;
  const dir=info.goal.angle;
  out.push(label(.5,.08,Math.min(.043,a*.06),(dir<-.16?'◀ ':'')+info.goal.name+' · '+Math.round(info.goal.distance)+' m'+(dir>.16?' ▶':'')),
    label(.5,.93,Math.min(.036,a*.045),'Hull '+s.hull+'   •   '+Math.round(speed*3.6)+' km/h   •   ALT '+Math.round(s.y)+' / '+info.goal.height+' m'));
  return out;
}
export default {
  title:'Ion Drift',duration:180,roaming:true,bodyTracking:true,handTracking:'none',decorations:false,
  background:['#090c25','#ec7496'],
  description:'Race the eclipse. Restore three relays and escape through the Ark Gate.',
  instructions:'Raise a hand to shoulder level for takeoff, both to boost. Reach overhead to climb, lean to steer and squat to descend and brake.',
  create:initial,
  update(s,frame) {
    if(s.done)return;
    const input=controls(frame);
    s.clock+=frame.dt;
    while(s.clock>=1/120-1e-10&&!s.done) {
      integrate(s,input,1/120);s.clock-=1/120;
    }
  },
  draw:drawFlight,
  preview(time,view) {
    const s=initial();s.t=time;s.y+=.85+.07*sin(time*1.8);
    return drawFlight(s,view,true);
  },
  finish(s) {
    if(s.step===4)return 'The convoy crossed safely. All 312 survivors are home.';
    if(!s.hull)return 'Hull breached. Brake before turning and watch for rock formations.';
    return 'The eclipse caught the convoy. Follow the beacon and use boost on open ground.';
  }
};
