import {stage3D} from './stage3d.js';

// World coordinates are in metres on the ground. Map Y increases south.
export const world3D=(()=>{
  const kinds=['Pine','Rock','Column','Crystal','Cube','Orb'];
  const actions=['Walk','Swipe','Reach','Pinch'];
  const item=(kind,x,y,role=0,size=9,points=10)=>({
    kind,x,y,role,size,points,rotation:0,move:0,depth:0,spin:role?0:4,rule:6
  });
  const base={three:true,scene:1,speed:5,duration:120,gravity:5,combo:0,action:0,
    roam:{x:32,y:56,angle:0},models:[]};
  const templates=[
    {...base,title:'Crystal Valley',objects:[
      item(3,32,40),item(3,19,29),item(3,45,29),item(5,32,11,0,11,25),
      item(2,25,33,1,12),item(2,39,33,1,12),item(2,27,13,1,10),item(2,37,13,1,10),
      item(0,18,43,1,12),item(0,46,45,1,13),item(0,12,21,1,10),item(0,50,19,1,12),
      item(1,20,15,1,7),item(1,43,13,1,8),item(1,15,48,1,7),item(1,51,38,1,6)
    ]},
    {...base,title:'Blank world',objects:[]}
  ];
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  const pos=o=>({x:o.x*.5,z:o.y*.32});
  const radius=o=>o.size*(o.role ? .15 : .075);
  const solid=o=>radius(o)*([.46,.83,.52][o.kind]??1);
  const rotation=i=>i*Math.PI/12;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  function validate(p) {
    for(const o of p.objects.filter(o=>o.role===1)) {
      if(distance(pos(p.roam),pos(o))<solid(o)+.3)throw Error('Move the starting flag away from a solid object.');
      if(p.objects.some(t=>!t.role&&distance(pos(t),pos(o))<solid(o)))throw Error('Move the collectible outside the solid object.');
    }
  }
  function landscape(kind) {
    const vertices=[],faces=[];
    const layer=(top,bottom,r1,r2,color,n=7)=>{
      const base=vertices.length;
      for(const [y,r] of [[top,r1],[bottom,r2]])for(let i=0;i<n;i++) {
        const a=i*Math.PI*2/n;
        vertices.push([Math.cos(a)*r,y,Math.sin(a)*r]);
      }
      for(let i=0;i<n;i++) {
        const a=base+i,b=base+(i+1)%n;
        faces.push([color,a,a+n,b+n,b]);
      }
      faces.push([color,...Array.from({length:n},(_,i)=>base+i)]);
    };
    if(kind===0) {
      layer(.2,1,.09,.14,0x924b32);
      layer(-.52,.6,.02,.6,0x126958);layer(-.87,.19,.02,.49,0x25a16e);layer(-1,-.21,.01,.35,0x83d56d);
    } else if(kind===1) {
      layer(-.43,-.07,.47,.95,0x8992bd);layer(-.07,.46,.95,.8,0x575680);
    } else {
      layer(-.9,.94,.33,.39,0xeac799,8);
      for(const y of [-1,.74])layer(y,y+.26,.54,.54,0xffe4ad,8);
      layer(-.65,-.52,.38,.38,0x10daca,8);
    }
    return {vertices,faces};
  }
  const props=[0,1,2].map(landscape);
  const mesh=(view,m,models)=>m.kind<3?view.mesh(props[m.kind],m):stage3D.mesh(view,m,models);
  const palettes=[
    [0x6c43ab,0x442f87,0x352768,0x372a6c,0x7052ab,'#f8acff'],
    [0x76d9c9,0x388d99,0x489869,0x4c9d6b,0xa4cc7b,'#fff4ad'],
    [0xe38b87,0x9b526c,0xb66858,0xbd7059,0xe6a360,'#ffefb3']
  ];
  const poly=faces=>({type:'mesh',x:0,y:0,faces});
  const disk=(x,y,radius,color,glow=0)=>({type:'circle',x,y,radius,color,glow});
  const label=(x,y,height,text,color='#ffffff')=>({type:'label',x,y,height,text,color});
  function camera(s,view) {
    const cos=Math.cos(s.yaw),sin=Math.sin(s.yaw);
    const local=({x,z})=>[(x-s.x)*cos+(z-s.z)*sin,(x-s.x)*sin-(z-s.z)*cos];
    // Match view3D's projection with a shorter focal length for a walking camera.
    const project=(x,z,h=0)=>[.5+.83*x/z/view.aspect,.5+.83*(1.48-h)/z];
    return {local,project};
  }
  function terrain(s,p,view,cam) {
    const [far,near,a,b,path,sun]=palettes[p.scene],out=[];
    const sunX=.5+Math.tan(.42-s.yaw)*.83/view.aspect;
    if(Math.cos(.42-s.yaw)>.3) out.push(disk(sunX,.22,.098,sun,.09));
    const faces=[];
    for(let layer=0;layer<2;layer++) {
      const start=s.yaw/(2*Math.PI)*32;
      for(let i=Math.floor(start)-15;i<start+15;i++) {
        const x=.5+(i-start)*.16/view.aspect,w=.24/view.aspect;
        const y=.28+.09*layer+.09*Math.cos(i*Math.PI/4+layer)*Math.sin(i*Math.PI/8+.5);
        faces.push([layer?near:far,x-w,.52,x,y,x+w,.52]);
        faces.push([layer?far:0xd4ece8,x,y,x+w*.45,.49,x+w,.52]);
      }
    }
    faces.push([a,0,.5,1,.5,1,1,0,1]);
    // Clip ground tiles at the near plane before perspective division.
    for(let j=0;j<10;j++)for(let i=0;i<16;i++) {
      const tile=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([x,y])=>cam.local({x:x*2,z:y*2.048}));
      const polygon=[];
      for(let k=0;k<4;k++) {
        const [x,z]=tile[k],[u,v]=tile[(k+1)%4];
        if((z>1)!==(v>1)) polygon.push([x+(u-x)*(1-z)/(v-z),1]);
        if(v>1)polygon.push([u,v]);
      }
      if(polygon.length<3 || polygon.every(([x,z])=>x>z*view.aspect*.64)||polygon.every(([x,z])=>-x>z*view.aspect*.64))continue;
      const color=(i===7||i===8)?path:(i+j)%2?a:b;
      faces.push([color,...polygon.flatMap(([x,z])=>cam.project(x,z))]);
    }
    out.push(poly(faces));return out;
  }
  function pose(o,s,cam,view) {
    const [x,z]=cam.local(o.at),r=radius(o);
    if(z<.16+r*.48||Math.abs(x)>z*view.aspect*.61+r)return null;
    const height=(o.role?r*(o.baseHeight??1):1.22+Math.sin(s.time*2+o.x)*.09)+o.depth*.14;
    const scale=1.6/.83;
    return {kind:o.kind,x:.5+x/view.aspect,y:.5+1.48-height,z:z*scale-1.6,radius:r,
      yaw:rotation(o.rotation)+s.time*o.spin*.32+s.yaw,range:z,lateral:x};
  }
  function game(id,p,background) {
    const objects=p.objects.map(o=>{
      const model=p.models?.[o.kind-6];
      const baseHeight=model?Math.max(...model.vertices.map(v=>v[1])):[1,.46,1,1,.65,1][o.kind];
      return {...o,at:pos(o),baseHeight};
    });
    const walls=objects.filter(o=>o.role===1);
    const total=objects.filter(o=>!o.role&&o.points>0).length;
    const rules=new Set(objects.filter(o=>!o.role).map(o=>stage3D.actionFor(p,o)));
    const border=[];
    for(let i=0;i<12;i++)for(const side of [-1,1]) {
      const tree=(x,z)=>border.push({...item(0,0,0,2,8+i%6),at:{x,z}});
      tree(16+side*17,i*1.91);tree(i*2.95,10+side*11.8);
    }
    return {
      id,title:p.title,duration:p.duration,background,decorations:false,roaming:true,
      bodyTracking:true,smoothSwipes:rules.has(1),
      handTracking:rules.has(3)?'pinch':rules.has(1)?'palm':'none',
      description:'Explore • Collect all '+total+' treasures. Use arrows or WASD to move.',
      instructions:'Raise a hand to walk, lean to turn and squat to back up. Or use the arrows or WASD. '+
        (rules.size===1&&rules.has(0)?'Walk up to treasures.':'Get close and use the action above each treasure. Practice with touch or mouse.')+
        (objects.some(o=>!o.role&&o.points<0)?' Avoid red rings.':''),
      create(){return {...pos(p.roam),yaw:rotation(p.roam.angle),time:0,found:0,taken:new Set(),pop:null}},
      update(s,{dt,drive={},pose:body,view,hits,swipes,palmSwipes}) {
        if(s.done)return;
        s.time+=dt;
        if(s.pop && (s.pop.life-=dt)<=0)s.pop=null;
        let {walk=0,turn=0,strafe=0}=drive;
        const left=body?.joints[11],right=body?.joints[12];
        if(left&&right) {
          const x=(left.x+right.x)/2-.5, y=(left.y+right.y)/2;
          turn=Math.abs(x)<.05?0:clamp((x-Math.sign(x)*.05)*13,-1,1);
          walk=y>.56?-1:[15,16].some(i=>body.joints[i]?.y<y-.09)?1:0;
        }
        s.yaw=(s.yaw+turn*dt*1.82)%(Math.PI*2);
        const step=dt*(1.8+p.speed*.55)/Math.max(1,Math.hypot(walk,strafe));
        const dx=step*(walk*Math.sin(s.yaw)+strafe*Math.cos(s.yaw));
        const dz=step*(-walk*Math.cos(s.yaw)+strafe*Math.sin(s.yaw));
        // Small substeps prevent crossing a thin obstacle during a slow frame.
        const steps=Math.max(1,Math.ceil(step/.14));
        const free=(x,z)=>!walls.some(o=>distance({x,z},o.at)<solid(o)+.29);
        for(let i=0;i<steps;i++) {
          const x=clamp(s.x+dx/steps,.32,31.68),z=clamp(s.z+dz/steps,.32,20.16);
          if(free(x,s.z))s.x=x;
          if(free(s.x,z))s.z=z;
        }
        const cam=camera(s,view);
        for(const o of objects) {
          if(o.role||s.taken.has(o))continue;
          const d=distance(s,o.at),rule=stage3D.actionFor(p,o);
          let hit=d<radius(o)+.62;
          if(rule!==0) {
            const model=pose(o,s,cam,view);
            if(!model||d>6)continue;
            const point=view.project(model),r=point.radius+.03;
            const inside=j=>j&&Math.hypot((j.x-point.x)*view.aspect,j.y-point.y)<r;
            if(rule===1)hit=[...swipes,...palmSwipes].some(v=>v.length>.01&&v.crosses(point,r));
            else if(!body)hit=hits(point,r);
            else if(rule===2)hit=[15,16].some(k=>inside(body.joints[k])&&(!body.depth||body.joints[k].z<-.45));
            else hit=body.hands.some(h=>h.pinching&&(inside(h.palm)||inside(h.joints[8])));
          }
          if(hit) {
            s.taken.add(o);s.score+=o.points;
            if(o.points>0)s.found++;
            s.pop={life:.8,points:o.points};
          }
        }
        if(s.found===total)s.done=true;
      },
      draw(s,view) {
        const cam=camera(s,view), out=terrain(s,p,view,cam),visible=[];
        for(const o of [...objects,...border]) {
          if(s.taken.has(o))continue;
          const m=pose(o,s,cam,view);
          if(m)visible.push({m,o});
        }
        visible.sort((a,b)=>b.m.range-a.m.range);
        for(const {o,m} of visible) {
          const q=view.project(m),[x,y]=cam.project(m.lateral,m.range);
          const shadow=q.radius*(o.role ? .8 : 1.1);
          if(y<1.2)out.push({type:'ellipse',x,y,width:shadow*2,height:shadow*.52,rotation:0,color:'#285363'});
          if(!o.role) {
            const color=o.points>0?'#fff388':'#ff4160';
            out.push({type:'ring',x:q.x,y:q.y,radius:q.radius*1.29,progress:1,color,glow:.02});
            const rule=stage3D.actionFor(p,o);
            if(rule&&m.range<6)out.push(label(x,q.y-q.radius*1.4,.04,actions[rule]));
          }
          out.push(mesh(view,m,p.models));
        }
        const w=.19/view.aspect,cx=1-w*.63,cy=.86;
        out.push(poly([[0x15213e,cx-w/2,cy-.066,cx+w/2,cy-.066,cx+w/2,cy+.066,cx-w/2,cy+.066]]));
        const map=pt=>[cx+w*(pt.x/32-.5),cy+.13*(pt.z/20.48-.5)];
        for(const o of objects) if(!o.role&&!s.taken.has(o))out.push(disk(...map(o.at),.006,o.points>0?'#ffee83':'#ff5480'));
        const [x,y]=map(s),arrow=(a,r)=>[x+Math.sin(a)*r/view.aspect,y-Math.cos(a)*r];
        out.push(poly([[0x75fff0,...arrow(s.yaw,.021),...arrow(s.yaw+2.46,.015),...arrow(s.yaw-2.46,.015)]]));
        out.push(label(.5,.085,.044,s.found+' / '+total+' found'));
        if(s.pop)out.push(label(.5,.32+s.pop.life*.12,.076,(s.pop.points>0?'+':'')+s.pop.points,'#ffea8a'));
        return out;
      },
      finish(s){return (s.done?'All treasures found! ':s.found+' of '+total+' found. ')+s.score+' points.'}
    };
  }
  return {kinds,actions,templates,mesh,game,validate};
})();
