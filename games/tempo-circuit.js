// Timed intervals. Both lanes share the clock, never the rep detector.
const moves=['Knee drives','Squats','Overhead reaches','Side reaches','Calf raises','Side steps','Side bends'];
const plans=[
  ['Full-body HIIT',30,15,[0,1,2,3],3],
  ['Low impact',20,25,[3,0,2],2],
  ['Leg endurance',35,25,[1,0],4],
  ['Arms only',25,20,[2,3],3],
  ['Gentle mobility',20,25,[6,4,5,3],2],
  ['Steady strength',30,20,[4,1,5,6],3]
];
const courses=plans.map(([name,work,rest,order,rounds])=>({
  name,work,rest,order,rounds,moves:order.map(i=>moves[i]),seconds:(work+rest)*order.length
}));
const ready=6;
const duration=c=>ready+c.seconds*c.rounds;
const label=(x,y,height,text,color='#f3f7ff')=>({type:'label',x,y,height,text,color});
const mint='#68f9c6',gold='#ffbe74',blue='#92baff';
const base=['Stand tall, feet down','Stand tall to start','Lower both hands','Bring arms to your sides',
  'Stand tall, feet flat','Bring your feet together','Stand tall and centered'];
const action=['Lift one knee at a time','Sit back into a squat','Reach up with both arms','Lift arms to shoulder level',
  'Rise up onto your toes','Step one foot out wide','Bend gently to one side'];
const back=['Place your foot down','Stand tall again','Lower both hands','Bring both arms down',
  'Lower your heels to the floor','Bring your feet back together','Return to tall and centered'];

function resetRep(s) {
  s.phase=0;s.hold=0;s.lastSide=0;s.pose=null;s.failed=false;s.flash=0;
}
function interval(s,remaining) {
  const c=s.course,span=c.work+c.rest;
  const elapsed=c.seconds*c.rounds-remaining;
  const index=Math.max(0,Math.floor(elapsed/span));
  const time=elapsed-index*span;
  const rest=time>=c.work;
  const move=c.order[index%c.order.length];
  return {index,move,rest,prep:time<0,seconds:Math.ceil(time<0?-time:(rest?span:c.work)-time),
    fraction:time<0?-time/ready:rest?(span-time)/c.rest:1-time/c.work,
    next:index+1===c.rounds*c.order.length?'Cool down':moves[c.order[(index+1)%c.order.length]]};
}

// Compare joint positions in torso-relative units. A rep must begin and
// end at neutral. A brief hold at each transition filters tracking jitter.
function measure(move,j) {
  const needed=move===2||move===3?[11,12,13,14,15,16]:
    move===6?[11,12,23,24]:
    move===4?[11,12,23,24,25,26,27,28,29,30,31,32]:[11,12,23,24,25,26,27,28];
  if(needed.some(i=>!j?.[i]))return null;
  const mean=(i,key='y')=>(j[i][key]+j[i+1][key])/2;
  const shoulder=mean(11),width=Math.abs(j[11].x-j[12].x);
  if(width<.045)return null;
  if(move<2||move===4||move===5) {
    const torso=mean(23)-shoulder;
    if(torso<.07)return null;
    const legs=[23,24].map(i=>(j[i+2].y-j[i].y)/torso);
    const mismatch=Math.abs(mean(23,'x')-mean(11,'x'))>width*.5;
    if(move===0) {
      const side=legs[0]<legs[1]?1:2;
      const foot=(j[28].y-j[27].y)*(side===1?1:-1);
      return {side,home:Math.min(...legs)>.48&&Math.abs(foot)<torso*.23,
        active:Math.min(...legs)<.35 && foot>torso*.23,
        cue:mismatch?'Keep your torso centered':''};
    }
    if(move===4) {
      // A calf raise lifts the whole body, so hip-to-ankle barely changes;
      // the foot segment is what rotates. Average how far the ankle and
      // heel sit above the planted toes, per foot, in torso units.
      const rise=[0,1].map(i=>((j[31+i].y-j[27+i].y)+(j[31+i].y-j[29+i].y))/2/torso);
      const shins=[0,1].map(i=>(j[27+i].y-j[25+i].y)/torso);
      const straight=Math.min(...legs,...shins)>.46;
      return {home:straight&&Math.max(...rise)<.11,active:straight&&Math.min(...rise)>.18,
        cue:!straight?'Keep your knees long':
          Math.abs(rise[0]-rise[1])>.09?'Lift both heels together':''};
    }
    if(move===5) {
      const stance=Math.abs(j[27].x-j[28].x)/width;
      const spread=[27,28].map(i=>Math.abs(j[i].x-mean(23,'x')));
      const crossed=(j[27].x-j[28].x)*(j[23].x-j[24].x)<0;
      return {side:spread[0]>spread[1]?1:2,home:stance<1.05,active:stance>1.55,
        cue:crossed?'Step out, then back together':''};
    }
    const shins=mean(27)-mean(25);
    if(shins<.1*torso)return null;
    const knees=Math.abs(j[25].x-j[26].x),feet=Math.abs(j[27].x-j[28].x);
    return {home:Math.min(...legs)>.53,active:Math.max(...legs)<.40,
      cue:feet<width*.65?'Widen your stance':knees<feet*.62?'Keep knees aligned with toes':
        mismatch?'Center hips under shoulders':''};
  }
  if(move===6) {
    const torso=mean(23)-shoulder;
    if(torso<.07)return null;
    // Shoulders shift sideways from the hips and the shoulder line tilts
    // toward the bend. Requiring both keeps a hip sway or a shrug from
    // counting. Side 1 is the landmark-left side, whichever way the
    // camera faces, matching knee drives.
    const shift=(mean(11,'x')-mean(23,'x'))/width;
    const tilt=(j[11].y-j[12].y)/width;
    const side=shift*Math.sign(j[23].x-j[24].x)>0?1:2;
    const aligned=side===1?tilt:-tilt;
    return {side,home:Math.abs(shift)<.16&&Math.abs(tilt)<.15,
      active:Math.abs(shift)>.38&&aligned>.16,
      cue:(Math.abs(shift)>.45&&aligned<.05)||(Math.abs(tilt)>.38&&Math.abs(shift)<.15)?
        'Bend gently from your waist':''};
  }
  const y=[15,16].map(i=>(j[i].y-shoulder)/width);
  const reach=[15,16].map(i=>Math.abs(j[i].x-mean(11,'x'))/width);
  const uneven=Math.abs(y[0]-y[1])>.52;
  const bent=[13,14].some(i=>j[i].y>shoulder+.32*width);
  return {home:Math.min(...y)>.57,
    active:move===2?Math.max(...y)<-.65:Math.max(...y.map(Math.abs))<.32&&Math.min(...reach)>1.12,
    cue:uneven?'Move both hands together':Math.max(...y)<.25&&bent?'Lift both elbows evenly':
      move===3&&Math.min(...y)<-.32?'Lower to shoulder level':''};
}
function coach(s,dt,pose) {
  const m=s.stage.move, p=measure(m,pose?.joints);
  if(!p) {
    resetRep(s);
    s.cue=m===2||m===3?'Show shoulders to hands':
      m===6?'Show shoulders and hips':'Show hips, knees and feet';
    return;
  }
  s.pose=pose;
  const sideError=(m===0||m===5||m===6)&&s.phase===1&&p.active&&s.lastSide===p.side;
  const fault=sideError?(m===0?'Alternate legs':m===5?'Alternate your lead foot':'Alternate sides'):p.cue;
  s.fault=!!fault;
  if(fault)s.flash=0;
  if(fault && s.phase===2)s.failed=true;
  s.cue=fault||[base[m],action[m],back[m]][s.phase];
  const matched=s.phase===1?p.active:p.home;
  s.hold=matched&&!fault?s.hold+dt:0;
  if(s.hold<.085)return;
  s.hold=0;
  if(s.phase===1)s.side=p.side;
  if(++s.phase===2)s.cue=back[m];
  if(s.phase===3) {
    if(!s.failed) {
      s.score++;s.counts[m]++;s.lastSide=s.side;s.flash=1.05;
    }
    s.phase=1;s.failed=false;
  }
}

// Local coordinates are measured in standing heights. Side views keep the
// planted foot fixed while the thigh and shin rotate around the knee.
function trainer(out,s,x,r,a) {
  const p=s.stage,m=p.rest?-1:p.move,side=m===0||m===1;
  const tempo=s.course.work<=20 ? .68:1;
  const t=s.time*tempo,cycle=t*(m===0?1.25:m===1||m===6 ? .42:.55);
  const ease=v=>.5-.5*Math.cos(Math.PI*2*v);
  const k=ease(cycle),dip=m===1?k:0,breath=.006*Math.sin(s.time*3);
  // Side bends sway through upright to the other side; the rest pulse k.
  const bend=m===6?Math.sin(cycle*Math.PI*2):0;
  const scale=(m===2?1.41:m===6?1.48:1.69)*r,faces=[];
  const xy=([u,v])=>[x+u*scale/a,.478+(v-(m===2 ? .426:m===6 ? .465:.501))*scale];
  const add=([u,v],dx,dy)=>[u+dx,v+dy];
  const arc=(q,len,b)=>add(q,len*Math.sin(b),len*Math.cos(b));
  function fill(ink,...pts){faces.push([ink,...pts.flatMap(xy)])}
  function oval(ink,[u,v],w,h=w){
    fill(ink,...Array.from({length:16},(_,i)=>[u+w*Math.cos(i*Math.PI/8),v+h*Math.sin(i*Math.PI/8)]));
  }
  // A tapered silhouette follows each bone. Profiles describe the outline,
  // with shadows and a narrow reflected rim on the fabric and skin.
  function contour(b,e,profile,colors){
    const [dx,dy]=[e[0]-b[0],e[1]-b[1]],len=Math.hypot(dx,dy);
    const section=(fraction)=>profile.map(([t,w,shift=0])=>{
      const z=w*fraction+shift;
      return add(b,t*dx+dy*z/len,t*dy-dx*z/len);
    });
    const left=section(-1),right=section(1),band=section(-.45);
    fill(colors[1],...left,...right.slice().reverse());
    fill(colors[0],...left,...band.reverse());
    fill(colors[2],...section(.66),...section(.90).reverse());
    return (t,w)=>add(b,t*dx+dy*w/len,t*dy-dx*w/len);
  }
  const skin=[0x984939,0xd98b60,0xffbc85],shade=[0x693235,0x995141,0xcb7653];
  const fabric=[0x182449,0x344378,0x5269a1],shadow=[0x101933,0x1c2a50,0x354775];
  const mint=0x63ffcd,hair=0x231a2e;
  const legs=[];
  // Calf raises lift the ankle (and with it knee, hip and head) while the
  // toes stay planted; side steps send one foot out and back, alternating
  // the lead, with a small lift mid-step instead of a slide.
  const heel=m===4?k:0,lead=Math.floor(cycle)%2?1:-1;
  for(const sign of [-1,1]){
    const lift=m===0&&sign===lead?k:0;
    const stepping=m===5&&sign===lead,air=stepping?.035*Math.sin(Math.PI*k):0;
    const foot=m===5?[sign*(.055+(stepping?.145*k:0)),.954-air]:
      [side?sign*.028:sign*.11,.954-heel*.06];
    let knee=arc(foot,-.237,side?-.065-dip*.46:sign*.12);
    let hip=arc(knee,-.246,side ? .065+dip*1.34:sign*.105);
    if(m===5){
      hip=[sign*.056+lead*k*.025,.474];
      knee=[(hip[0]+foot[0])/2+sign*.008,.716];
    }
    const raised=arc(hip,.246,.065+lift*1.47);
    legs.push({hip,knee:lift?raised:knee,foot,lift,sign,air:air+heel*.06});
  }
  const hip=[(legs[0].hip[0]+legs[1].hip[0])/2,legs[0].hip[1]];
  const shoulder=arc(hip,-.277,-dip*.58-(m===0 ? .07:0)-bend*.38);
  shoulder[1]+=breath*.6;
  const head=m===6?arc(shoulder,-.119,-bend*.38):add(shoulder,side ? .024:0,-.119);
  function leg({hip:b,knee,foot,lift,sign}){
    const far=side&&sign<0,ink=far?shadow:fabric;
    const ankle=lift?arc(knee,.237,-.065-.42*lift):foot;
    const thigh=contour(b,knee,[[-.12,.042],[.05,.057],[.27,.054],[.55,.046,.004],[.87,.032],[1,.03]],ink);
    oval(ink[1],knee,.03);
    const calf=contour(knee,ankle,[[0,.029],[.15,.03],[.3,.035,-.004],[.48,.032,-.004],[.78,.02],[1,.016]],ink);
    if(!far){
      fill(0x8893ed,thigh(.16,-.043),thigh(.28,-.022),thigh(.72,-.034));
      fill(mint,calf(.62,-.026),calf(.77,.02),calf(.83,.018),calf(.69,-.023));
    }
    // On a calf raise the shoe pivots on the toes: heel end rises with the
    // ankle, toe end stays at floor level.
    const shoe=(u,v)=>add(ankle,(side?1:sign*.64*(1-heel*.3))*u-lift*v*.26,
      v+lift*u*.26+heel*u*.5);
    fill(far?0x768dac:0xecf4ff,shoe(-.024,-.02),shoe(.017,-.018),shoe(.048,.004),shoe(.096,.018),shoe(.101,.036),shoe(-.03,.037));
    fill(far?0x305568:mint,shoe(-.03,.025),shoe(.12,.026),shoe(.1,.042),shoe(-.032,.042));
    fill(ink[1],shoe(0,.001),shoe(.046,.013),shoe(.013,.016));
  }
  function arm(sign){
    const far=side&&sign<0,inks=far?shade:skin;
    // A side bend drops the shoulder on the bend side and lifts the other.
    const b=add(shoulder,sign*(side ? .02:.102),.011+(m===6?sign*bend*.038:0));
    const swing=(legs[0].lift-legs[1].lift)*sign;
    // Side bends: the arm opposite the bend reaches up and over, the arm
    // on the bend side slides down toward the thigh.
    const reach=m===6?(sign*bend<0?Math.abs(bend)*3.05:-Math.abs(bend)*.5):
      (m===2?2.72:m===3?1.39:m===4?.28:m===5?.35:0)*k;
    const angle=side ? .06+dip*1.39+swing*.91:sign*(.18+reach);
    const elbow=arc(b,.152,angle);
    const lower=side?angle+(m===0?1.36:.16):angle+sign*.07;
    const wrist=arc(elbow,.142,lower);
    oval(inks[1],b,.033);
    contour(b,elbow,[[0,.032],[.2,.033],[.44,.027],[.67,.026],[1,.02]],inks);
    oval(inks[1],elbow,.02);
    const fore=contour(elbow,wrist,[[0,.019],[.23,.024],[.42,.022],[.82,.015],[1,.013]],inks);
    if(sign===1){
      fill(hair,fore(.73,-.018),fore(.73,.018),fore(.87,.017),fore(.87,-.017));
      oval(0x6ddcff,fore(.8,0),.009);
    }
    const end=arc(wrist,m===0 ? .04:.069,lower);
    contour(wrist,end,[[0,.012],[.24,.02],[.54,.018],[.88,.012],[1,.004]],inks);
    oval(inks[1],add(arc(wrist,.026,lower),.013*Math.cos(lower),-.013*Math.sin(lower)),.009,.013);
  }
  oval(0x06102a,[0,1.005],.24,.02);
  for(const l of legs)if(!l.lift)oval(0x39647b,add(l.foot,m===4?l.sign*.035:.028,.049+l.air),.105,.008);
  // Hair has a small phase lag as the head rises and falls.
  const tie=add(head,-.049,-.036);
  contour(tie,add(tie,-.08+.012*Math.sin(cycle*6.28),.138-.035*ease(cycle-.1)),
    [[0,.01],[.17,.03,-.026],[.52,.022,-.025],[.86,.012,-.007],[1,.001]],[0x16132a,hair,0x543143]);
  oval(mint,tie,.014);
  leg(legs[0]);if(side)arm(-1);
  leg(legs[1]);
  oval(fabric[1],hip,side ? .083:.111,.058);
  const waist=add(hip,0,-.084);
  contour(waist,hip,[[0,.075],[.55,.094],[1,side ? .075:.102]],fabric);
  contour(head,shoulder,[[0,.025],[.66,.024],[1,.061]],skin);
  const torso=contour(shoulder,add(hip,0,-.05),
    [[-.052,.038],[0,side ? .046:.089],[.09,side ? .065:.109],[.32,side ? .079:.099,side ? .009:0],
     [.54,.077],[.79,.069],[1,.082]],[0x097878,0x1db6a7,0x62e6c6]);
  fill(0x102242,torso(.83,-.072),torso(.87,.075),torso(1,.082),torso(1,-.082));
  fill(mint,torso(.29,.018),torso(.23,.056),torso(.28,.052),torso(.34,.016));
  if(!side)arm(-1);
  arm(1);
  // Jaw, cheeks, ears, brow, nose, eyes and mouth in head-local coordinates.
  const H=(u,v)=>add(head,u,v);
  oval(hair,H(-.006,-.009),.058,.069);
  for(const sign of [-1,1])oval(skin[1],H(.048*sign,.011),.009,.013);
  fill(skin[1],H(-.045,-.034),H(.048,-.036),H(.049,.019),H(.037,.048),
    H(side ? .025:.009,.061),H(side ? .012:-.009,.061),H(-.038,.038),H(-.046,.005));
  if(side){
    fill(hair,H(-.056,-.02),H(.013,-.051),H(-.012,.017),H(-.014,.048),H(-.041,.03));
    fill(skin[2],H(.047,-.002),H(.061,.021),H(.043,.023));
    oval(skin[1],H(-.005,.012),.009,.013);
  }else fill(skin[0],H(0,.002),H(-.006,.023),H(.005,.024));
  fill(hair,H(-.05,-.045),H(.038,-.05),H(.051,-.029),H(-.008,-.035),H(-.044,-.016));
  fill(mint,H(-.061,-.041),H(.048,-.036),H(.052,-.024),H(-.059,-.029));
  for(const u of side?[.034]:[-.021,.021]){
    fill(hair,H(u-.014,-.007),H(u+.008,-.011),H(u+.014,-.005),H(u-.01,-.003));
    oval(0xfff6df,H(u,.005),.011,.005);
    oval(hair,H(u+(side ? .005:0),.005),.0048);
  }
  const lip=side ? .038:0;
  fill(0x9c3e43,H(lip-.015,.033),H(lip+.013,.034),H(lip,.041));
  out.push({type:'mesh',x:0,y:0,faces});
}
function encouragement(s) {
  const p=s.stage;
  if(p.prep)return p.seconds<=3?'Start in '+p.seconds:'Find your rhythm';
  if(p.rest)return p.seconds<=4?'Up next · '+p.next:p.next==='Cool down'?'You finished the circuit!':'Interval complete. Catch your breath.';
  if(s.flash)return s.score%5===0?'Five stars! Great consistency.':['Nice control!','One more in the bank!','You found your rhythm!','Keep that steady pace!'][s.score%4];
  if(!s.guided&&(!s.pose||s.fault))return '';
  if(p.seconds<=4)return 'Last few seconds. Your pace.';
  if(p.seconds===Math.ceil(s.course.work/2))return 'Halfway through this interval!';
  return ['Smooth and steady','Make each movement count','Stay in your rhythm','You’ve got this'][Math.floor(s.time/5)%4];
}
// One speaker per session. Re-evaluate corrections from the current frame
// instead of queuing advice that might no longer apply.
function announcer() {
  let phase='',next=0,turn=0,lastPraise=-1,half=false,closing=false;
  const lanes=[];
  return (states,playing)=>{
    const {stage:p,time:t,course:c}=states[0];
    const key=!playing?'done':p.prep?'prep':p.index+(p.rest?'rest':'work');
    const say=(text,seconds=3)=>{next=t+seconds;return text};
    if(phase!==key){
      phase=key;half=closing=false;
      lanes.length=0;
      if(!playing)return say('Circuit complete. Great work! Take time to cool down.');
      if(p.prep)return say('Get ready for '+moves[p.move]+'. '+(states.length===2?'Player one on the left. Player two on the right.':'Follow the coach.'));
      if(p.rest)return say(p.next==='Cool down'?'Last interval done. Catch your breath.':'Time to recover. Up next, '+p.next+'.');
      return say(moves[p.move]+'. '+action[p.move]+'.',2.6);
    }
    if(!playing||p.rest||p.prep)return;
    for(const [i,s] of states.entries()){
      const issue=!s.guided && (s.fault||!s.pose)?s.cue:'';
      const lane=lanes[i]??={since:t,issue:'',last:new Map(),milestone:0};
      if(lane.issue!==issue){lane.issue=issue;lane.since=t}
    }
    if(t<next)return;
    const prefix=i=>states.length===1?'':i===0?'Player one, ':'Player two, ';
    for(let j=0;j<states.length;j++){
      const i=(turn+j)%states.length,lane=lanes[i],cue=lane.issue;
      if(!cue||t-lane.since<.35||t-(lane.last.get(cue)??-20)<9)continue;
      lane.last.set(cue,t);turn=(i+1)%states.length;
      return say(prefix(i)+cue+'.',2.8);
    }
    if(lanes.some(l=>l.issue))return;
    for(const [i,s] of states.entries()){
      if(s.score&&s.score%5===0&&s.flash&&lanes[i].milestone!==s.score){
        lanes[i].milestone=s.score;
        return say(prefix(i)+s.score+' reps. Nice consistency!');
      }
    }
    if(p.seconds<=5&&!closing){
      closing=true;return say('Last few seconds. Keep your own pace.');
    }
    if(!half&&p.seconds<=Math.ceil(c.work/2)&&p.seconds>6){
      half=true;
      const lines=['Halfway there. Smooth and steady.','Halfway through. You’ve got this.','Stay in your rhythm. Halfway there.'];
      lastPraise=(lastPraise+1)%lines.length;
      return say(lines[lastPraise]);
    }
  };
}

export default {
  announcer,
  title:'Tempo Circuit',courses,bodyTracking:true,handTracking:'none',decorations:false,
  description:'Interval training for one or two. Match the coach and complete controlled reps.',
  instructions:'Warm up first. Stand far enough back to show your feet. For two players, stand side by side and stretch both arms out to calibrate.',
  background:['#09152c','#123d47'],duration:duration(courses[0]),
  clearInput:resetRep,
  configure({course=0,rounds,guided=false}={}) {
    const c={...(courses[course]||courses[0])};
    if(Number.isInteger(rounds)&&rounds>=1&&rounds<=8)c.rounds=rounds;
    return {duration:duration(c),course:c,guided};
  },
  create(random,settings) {
    const {course,guided}=settings||this.configure();
    const s={score:0,course,guided,counts:moves.map(()=>0),time:0,cue:''};
    resetRep(s);s.stage=interval(s,duration(course));return s;
  },
  update(s,{dt,remaining,pose}) {
    s.time+=dt;s.flash=Math.max(0,s.flash-dt);
    const stage=interval(s,remaining);
    if(stage.index!==s.stage.index||stage.rest||stage.prep)resetRep(s);
    s.stage=stage;
    if(!stage.rest&&!stage.prep&&!s.guided)coach(s,dt,pose);
  },
  draw(s,{aspect:a}) {
    const out=[],p=s.stage,c=s.course,m=p.move,ink=p.rest?gold:mint;
    const text=(y,size,str,color)=>out.push(label(.5,y,Math.min(size,a*1.55/Math.max(1,str.length)),str,color));
    const r=Math.min(.221,a*.29),dual=!s.guided,center=dual ? .27 : .5;
    text(.065,.036,(p.prep?'GET READY':p.rest?'RECOVER':'WORK')+'   /   ROUND '+(1+Math.floor(p.index/c.order.length))+' OF '+c.rounds,ink);
    text(.158,.074,p.rest?'Rest':moves[m]);
    const pulse=(1+Math.cos(s.time*4*Math.PI))/2;
    out.push({type:'circle',x:center,y:.478,radius:r*.99,color:'#101f39',glow:r*(.06+.055*pulse)});
    for(const [color,progress] of [['#325876',1],[ink,p.fraction]])out.push({type:'ring',x:center,y:.478,radius:r,progress,color});
    const tip=p.fraction*Math.PI*2;
    out.push({type:'circle',x:center+Math.cos(tip)*r/a,y:.478+Math.sin(tip)*r,radius:.009,color:'#ffffff',glow:.02});
    trainer(out,s,center,r,a);
    if(s.flash){
      const t=1-s.flash/1.05;
      for(let i=0;i<16;i++){
        const angle=i*Math.PI/8,d=r*(1+.27*t);
        out.push({type:'circle',x:center+Math.cos(angle)*d/a,y:.478+Math.sin(angle)*d,
          radius:.008*(1-t),color:i%2?gold:mint});
      }
    }
    if(dual) {
      // The user's side is a camera panel, always in the same place: the
      // local feed where the receiver has one, a consistent skeleton where
      // only landmarks cross the network. No model that flickers in and out.
      out.push({type:'camera',x:.73,y:.478,width:.44,height:.56,
        joints:s.pose ? s.pose.joints.map(j => j ? [j.image.x,j.image.y] : null) : []});
      for(const [x,name] of [[.27,'COACH'],[.73,'YOU']])out.push(label(x,.736,Math.min(.031,a*.06),name,blue));
    }
    // Complete a five-rep chain to light all five stars.
    if(!s.guided&&!p.prep){
      const filled=s.flash&&s.score%5===0?5:s.score%5;
      for(let i=0;i<5;i++)out.push(label(.5+(i-2)*Math.min(.065,.052/a),.234,
        Math.min(.036,a*.065),i<filled?'★':'☆',i<filled?gold:'#6889a4'));
    }
    text(.796,.05,p.seconds+'s   ·   '+(s.guided?'Follow along':s.score+' reps'),ink);
    text(.875,.044,p.prep?'Watch the coach':p.rest?'Next · '+p.next:s.guided?action[m]:s.cue);
    const message=encouragement(s);
    if(message)text(.947,.036,message,s.flash?gold:ink);
    out[0].recovery=p.rest||p.prep;
    return out;
  },
  finish(s) {
    const summary=s.course.order.map(i=>moves[i]+' '+s.counts[i]).join(' · ');
    return (s.guided?'Guided circuit complete.':summary+'.')+ ' Cool down at an easy pace.';
  },
  together:(a,b)=>'Team total · '+(a.score+b.score)+' reps. Cool down together at an easy pace.'
};
