import {harvest3D} from './harvest.js';

// The same scene drives the editing canvas, practice rounds and all arcade builds.
export const stage3D = (() => {
  const kinds = ['Melon','Orange','Apple','Crystal','Cube','Orb'];
  const moves = ['Still','Toss','Fly out','Orbit','Fall'];
  const actions = ['Touch','Swipe','Reach','Pinch','Lean','Squat'];
  const limit = 10;
  const templates = [
    ['Orchard Slice',2,1,1,[[0,13,25,12,4],[1,27,15,10,7],[2,44,20,12,3],[0,53,35,9,6]]],
    ['Crystal Rush',0,2,2,[[3,16,19,11,5],[4,34,34,10,7],[3,48,16,11,5],[5,20,43,9,3]]],
    ['Body Beats',1,4,0,[[5,14,26,12,4],[4,32,43,11,6,5],[5,50,26,12,4]]],
    ['Blank 3D',2,1,1,[]]
  ].map(([title,scene,action,move,objects])=>({
    title,three:true,scene,action,gravity:5,combo:action===1?1:0,speed:4,duration:45,
    objects:objects.map(([kind,x,y,size,depth,rule=6])=>({kind,x,y,size,depth,spin:5,rule,move,points:10}))
  }));

  // Build faceted solids with a matching capped half for every slice.
  function solid(kind,half) {
    const vertices=[],faces=[];
    const sides=[6,4,10][kind];
    const colors=[ [0x30ddff,0x3f8eff,0x73fff6], [0x9650fc,0xf968ff,0x6045ed], [0xffbb26,0xff9a15,0xffe75e] ][kind];
    const profile=[[[0,.77],[.24,.73],[1,.03]],[[0,.93],[.55,.93],[.65,.8]],
      [[0,1],[.34,.93],[.64,.73],[.89,.43],[1,.04]]][kind];
    const rows=half ? profile : [...profile.slice(1).reverse().map(([h,r])=>[-h,r]),...profile];
    for(const [y,r] of rows) {
      const base=vertices.length;
      for(let i=0;i<sides;i++) {
        const angle=(i+.5)*Math.PI*2/sides;
        vertices.push([Math.cos(angle)*r,y,Math.sin(angle)*r]);
      }
      if(base===0) continue;
      for(let i=0;i<sides;i++) {
        const a=base+i,b=base+(i+1)%sides;
        faces.push([colors[(i+base/sides)%3],a-sides,a,b,b-sides]);
      }
    }
    const cap=Array.from({length:sides},(_,i)=>i);
    faces.push([half?0xfff0c5:colors[2],...cap],[colors[0],...cap.map(i=>vertices.length-1-i)]);
    return {vertices,faces};
  }
  const models=[harvest3D.whole,harvest3D.halves].map((fruit,half)=>[
    ...fruit.slice(0,3),...[0,1,2].map(kind=>solid(kind,half))
  ]);
  const mesh=(view,o,custom=[])=>{
    if(o.kind<3){const t=view.project(o);return {type:'fruit',kind:o.kind,cut:!!o.cut,x:t.x,y:t.y,radius:t.radius,rotation:o.roll||0}}
    return o.kind>=6 ? view.mesh(custom[o.kind-6],o,true) : view.mesh(models[o.cut?1:0][o.kind],o);
  };
  const gravity=p=>.75+p.gravity*.24;
  const actionFor=(p,o)=>o.rule===6?p.action:o.rule;
  const height=o=>o.y/64;
  // Anchors are stored in screen coordinates. A toss passes through its anchor
  // at the apex, so dragging it sets both the launch height and the aiming point.
  function flight(p,o,i,t=0) {
    const z=(o.depth-5)*.105;
    const x=.5+(o.x/64-.5)*(1+z/1.6), y=.5+(height(o)-.5)*(1+z/1.6);
    const rate=.52+p.speed*.12, speed=o.spin*.38;
    const m={kind:o.kind,x,y,z,radius:o.size/100,pitch:-.24+t*speed*.21,yaw:.42+t*speed,roll:(i%2?1:-1)*(.14+t*speed*.36),vx:0,vy:0};
    if(o.move===1) {
      const g=gravity(p), span=Math.sqrt(2*(1.45-y)/g);
      const cycle=2*span, u=((t*rate+span)%cycle+cycle)%cycle-span;
      m.untilLaunch=(span-u)/rate;
      const dx=(x<.5?1:-1)*.15/span;
      m.x+=dx*u; m.y+=g*u*u/2; m.z-=u*.28/span;
      m.vx=dx*rate; m.vy=g*u*rate;
    } else if(o.move===2) {
      const u=t*rate*2.2;
      // Move along the viewing ray so even an off-center target stays in view.
      m.z=Math.max(-.83,z+.38*Math.sin(u));
      m.x=.5+(o.x/64-.5)*(1+m.z/1.6);
      m.y=.5+(height(o)-.5)*(1+m.z/1.6);
    } else if(o.move===3) {
      const u=t*rate*1.8;
      m.x+=.12*Math.sin(u); m.y+=.065*(Math.cos(u)-1); m.z+=.27*Math.sin(u*2);
      m.vx=.216*rate*Math.cos(u); m.vy=-.117*rate*Math.sin(u);
    } else if(o.move===4) {
      const g=gravity(p)*.34;
      const u=(t*rate+Math.sqrt(2*(y+.42)/g))%Math.sqrt(2*1.9/g);
      m.y=-.42+g*u*u/2; m.vy=g*u*rate;
      m.untilLaunch=(Math.sqrt(2*1.9/g)-u)/rate;
    }
    return m;
  }

  function bodyMotion(state,pose) {
    const a=pose?.joints[11], b=pose?.joints[12];
    if(!a||!b) return null;
    const x=(a.x+b.x)/2, y=(a.y+b.y)/2;
    if(Math.abs(x-.5)<.045) state.leanReady=true;
    if(y<.51) state.squatReady=true;
    const lean=state.leanReady && Math.abs(x-.5)>.078 ? Math.sign(x-.5) : 0;
    const squat=state.squatReady && y>.56;
    if(lean) state.leanReady=false;
    if(squat) state.squatReady=false;
    return {lean,squat,x,y};
  }
  function game(id,p,background,sky) {
    const rules=new Set(p.objects.map(o=>actionFor(p,o)));
    const body=rules.has(4)||rules.has(5);
    const mixed=rules.size>1;
    const cues=['Touch a target','Swipe with either hand','Aim and reach forward','Pinch over a target',
      'Lean toward a target and return to center','Squat and stand up'];
    const hazard=p.objects.some(o=>o.points<0);
    let backdrop,ratio;
    return {
      id,title:p.title,duration:p.duration,background,decorations:false,hasModels:!!p.models?.length,
      smoothSwipes:rules.has(1),bodyTracking:body,
      handTracking:rules.has(3)?'pinch':rules.has(1)?'palm':'none',
      description:'3D · '+[...rules].map(i=>actions[i]).join(' + ')+(hazard?' · Avoid red rings':''),
      instructions:[...rules].map(i=>cues[i]+'.').join(' ')+(hazard?' Avoid red rings.':'')+
        (p.combo?' Chain hits for bonuses.':'')+' Practice with touch or mouse.',
      create() {
        return {time:0,chain:0,comboTime:0,leanReady:true,squatReady:true,targets:p.objects.map((o,i)=>({
          i,model:flight(p,o,i),age:0,cool:0
        })),objects:[],drops:[],trails:[],blades:[],popups:[]};
      },
      update(s,frame) {
        const {dt,pose,view,aspect,hits}=frame;
        s.time+=dt;s.comboTime-=dt;
        for(const key of ['objects','trails','drops','popups']) s[key]=s[key].filter(a=>(a.life-=dt)>0);
        for(const group of [s.objects,s.drops]) for(const part of group) {
          part.x+=part.vx*dt;part.y+=part.vy*dt+gravity(p)*dt*dt*.5;
          part.vy+=gravity(p)*dt;
          if(part.cut) {
            part.z=Math.max(-1.15,part.z+part.vz*dt);
            part.pitch+=3.5*dt;part.yaw+=part.spin*dt;part.roll+=part.spin*.48*dt;
          }
        }
        const cuts=harvest3D.slicePaths(s,frame);
        s.motion=body?bodyMotion(s,pose):null;
        for(const target of s.targets) {
          const {i}=target,o=p.objects[i], action=actionFor(p,o);
          target.age+=dt;
          if((target.cool-=dt)>0) continue;
          const m=target.model=flight(p,o,i,target.age);
          const point=view.project(m),r=point.radius;
          if(point.y<0||point.y>1||point.x<0||point.x>1) continue;
          const inside=j=>j && Math.hypot((j.x-point.x)*aspect,j.y-point.y)<r+.018;
          let hit;
          if(action===1) hit=cuts.find(c=>c.swipe.crosses(point,r+c.extra));
          else if(!pose) hit=hits(point,r);
          else if(action===4) hit=s.motion?.lean===(point.x<.5?-1:1);
          else if(action===5) hit=s.motion?.squat;
          else if(action===3) hit=pose.hands.some(h=>h.pinching && (inside(h.joints[8])||inside(h.palm)));
          else hit=[15,16].some(k=>{
            const wrist=pose.joints[k], palm=pose.hands.find(h=>h.id===k)?.palm;
            if(!inside(wrist)&&!inside(palm)) return false;
            return action===0 || !pose.depth || (palm?.z??wrist?.z)<-(.5+m.z*.23);
          });
          if(!hit) continue;
          target.cool=m.untilLaunch??.85;
          harvest3D.splitFruit(s,m,hit.swipe??{angle:.12},aspect);
          s.chain=o.points<0?0:s.comboTime>0?s.chain+1:1;
          s.comboTime=.75;
          const bonus=p.combo*Math.max(0,s.chain-1)*5;
          const points=o.points+bonus;
          s.score+=points;
          const text=(bonus?s.chain+'×  ':'')+(points>0?'+':'')+points;
          s.popups.push({...m,life:.72,text});
        }
      },
      draw(s,view) {
        if(ratio!==view.aspect) { ratio=view.aspect;backdrop=sky(p.scene,ratio) }
        const shapes=backdrop.slice(), ordered=s.objects.slice();
        for(const target of s.targets) if(target.cool<=0) ordered.push({...target.model,slot:target.i});
        ordered.sort((a,b)=>b.z-a.z);
        for(const m of ordered) {
          const point=view.project(m);
          if(point.y>1+point.radius*1.5||point.y< -point.radius*1.5) continue;
          if(!m.cut) {
            const o=p.objects[m.slot],rule=actionFor(p,o);
            if(o.points<0) shapes.push({type:'ring',...point,radius:point.radius*1.22,progress:1,color:'#ff597c'});
            if(mixed||rule>=4) shapes.push({type:'label',x:point.x,y:point.y-point.radius-.027,
              height:.04,text:rule===4?(point.x<.5?'Lean left':'Lean right'):actions[rule],color:'#ffffff'});
          }
          shapes.push(mesh(view,m,p.models));
        }
        if(rules.has(3) && s.blades.length && !s.blades.some(b=>b.palm)) {
          shapes.push({type:'label',x:.5,y:.93,height:.04,text:'Show your fingers to pinch',color:'#fff1b3'});
        }
        if(s.motion) {
          const {x,y}=s.motion;
          shapes.push({type:'ring',x,y,radius:.035,progress:1,color:'#ffe084',glow:.012});
        }
        harvest3D.drawEffects(s,view,shapes);
        return shapes;
      }
    };
  }
  return {templates,kinds,moves,actions,limit,flight,mesh,game,actionFor};
})();
