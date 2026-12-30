import {world3D} from './world.js';
import {stage3D} from './stage3d.js';

// All versions are data only. This module also runs in Apple TV's JavaScriptCore.
// KB2 adds gravity and combos, then depth, spin and action to each object.
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
export const studioKinds = ['Star','Gem','Bubble','Heart','Coin','Mine'];
export const studioScenes = ['Galaxy','Lagoon','Sunset'];
export const studioMoves = ['Still','Drift','Fall','Bounce'];
export const studioActions = ['Touch','Swipe','Reach','Pinch'];
export const studioScores = [-50,-25,-10,-5,1,5,10,15,20,25,50,100];
export const objectLimit = 16;

// KB3 stores a small table of geometry once, even when a model is reused.
// Fixed-width fields keep the format portable to JSCore without binary APIs.
export const maxProjectLength=49152;
export function checkModels(models) {
  const invalid=()=>{throw Error('Check the mesh data. A project fits 4 models, 2,048 vertices and 2,048 triangles in total.')};
  if(!Array.isArray(models)||models.length>4) invalid();
  let vertices=0,faces=0;
  for(const m of models) {
    if(!m||typeof m.name!=='string'||!m.name.trim()||m.name.length>32||
       !Array.isArray(m.vertices)||!Array.isArray(m.faces)||!m.faces.length||
       m.vertices.length>1536||m.faces.length>1024) invalid();
    vertices+=m.vertices.length;faces+=m.faces.length;
    if(vertices>2048||faces>2048) invalid();
    if(!m.vertices.every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)) ||
       !m.faces.every(f=>Array.isArray(f)&&f.length===4&&f.every((n,i)=>Number.isInteger(n)&&n>=0&&n<(i?m.vertices.length:16777216)))) invalid();
  }
}
function packScene(p) {
  const pair=n=>alphabet[n>>6]+alphabet[n&63];
  const models=(p.models??[]).map(m=>[m.name,
    m.vertices.flat().map(x=>pair(Math.round(x*2047)+2047)).join(''),
    m.faces.map(([rgb,a,b,c])=>pair(rgb>>12)+pair(rgb&4095)+pair(a)+pair(b)+pair(c)).join('')]);
  const rows=p.objects.map(o=>[o.kind,o.x,o.y,o.size,o.move,o.points,o.depth,o.spin,o.rule,...(p.roam?[o.role,o.rotation]:[])]);
  const data=[p.title.trim(),p.duration,p.scene,p.action,p.speed,p.gravity,p.combo,
    p.roam?[p.roam.x,p.roam.y,p.roam.angle]:null,rows,models];
  const code='KB3.'+encodeURIComponent(JSON.stringify(data));
  if(code.length>maxProjectLength)throw Error('Reduce the number or complexity of your models.');
  return code;
}
function unpackScene(code) {
  const tuple=(v,n)=>{if(!Array.isArray(v)||v.length!==n) throw Error();return v};
  const [title,duration,scene,action,speed,gravity,combo,start,rows,assets]=tuple(JSON.parse(decodeURIComponent(code.slice(4))),10);
  if(!Array.isArray(assets)||assets.length>4||!Array.isArray(rows)||rows.length>32)throw Error();
  const models=assets.map(row=>{
    const [name,vs,fs]=tuple(row,3);
    const unpack=(str,n,decode)=>{
      if(typeof str!=='string'||str.length%n||!/^[a-zA-Z0-9_-]+$/.test(str))throw Error();
      const result=[];
      for(let i=0;i<str.length;i+=n){
        const line=[];
        for(let j=i;j<i+n;j+=2)line.push(alphabet.indexOf(str[j])*64+alphabet.indexOf(str[j+1]));
        result.push(decode(line));
      }
      return result;
    };
    return {name,vertices:unpack(vs,6,v=>v.map(n=>(n-2047)/2047)),faces:unpack(fs,10,([hi,lo,a,b,c])=>[hi*4096+lo,a,b,c])};
  });
  const objects=rows.map(row=>{
    const [kind,x,y,size,move,points,depth,spin,rule,role,rotation]=tuple(row,start?11:9);
    return {kind,x,y,size,move,points,depth,spin,rule,...(start?{role,rotation}:{})};
  });
  const p={three:true,title,duration,scene,action,speed,gravity,combo,objects,models};
  if(start!==null) {
    const [x,y,angle]=tuple(start,3);
    p.roam={x,y,angle};
  }
  return checkProject(p);
}

export function checkProject(p,draft=false) {
  const three = p?.three === true;
  const roaming=!!p?.roam, models=p?.models??[];
  checkModels(models);
  const valid = (x,min,max) => Number.isInteger(x) && x >= min && x <= max;
  if((models.length&&!three)||(roaming&&(!three ||!valid(p.roam.x,2,62)||!valid(p.roam.y,3,61)||!valid(p.roam.angle,0,23)))) throw Error('Check the starting position.');
  if (!p || (p.three!=null && typeof p.three!=='boolean') || typeof p.title !== 'string' || !p.title.trim() || p.title.length > 36 ||
      /[\x00-\x1f\x7f\u2028\u2029]/.test(p.title) || !valid(p.duration,10,180) ||
      !valid(p.scene,0,2) || !valid(p.action,0,three&&!roaming?5:3) ||
      (three && (!valid(p.gravity,1,10) || !valid(p.combo,0,2))) || !valid(p.speed,1,10) ||
      !Array.isArray(p.objects) || !valid(p.objects.length,draft?0:1,roaming?32:three?stage3D.limit:objectLimit) ||
      !p.objects.every(o => o && valid(o.kind,0,5+models.length) && valid(o.x,2,62) && valid(o.y,3,61) &&
        valid(o.size,4,13) && studioScores.includes(o.points) && valid(o.move,0,roaming?0:three?4:3) &&
        (!roaming || (valid(o.role,0,2)&&valid(o.rotation,0,23)&&(o.rule===6||valid(o.rule,0,3)))) &&
        (!three || (valid(o.depth,0,10) && valid(o.spin,0,10) && valid(o.rule,0,6))))) {
    throw Error('Check the game name, settings and objects.');
  }
  if(!draft && !p.objects.some(o=>o.points>0&&(!roaming||o.role===0))) throw Error('Add at least one collectible with positive points.');
  if(!draft && p.objects.reduce((n,o)=>n+(models[o.kind-6]?.faces.length??0),0)>6144) throw Error('Use fewer copies of detailed models. The scene allows 6,144 imported triangles.');
  if(!draft && roaming) world3D.validate(p);
  return p;
}

export function projectCode(p) {
  checkProject(p);
  if(p.roam||p.models?.length) return packScene(p);
  const head = [p.scene,p.action,p.speed];
  if (p.three) head.push(p.gravity,p.combo);
  const data = p.objects.flatMap(o => [o.kind,o.x,o.y,o.size,studioScores.indexOf(o.points),o.move,
    ...(p.three ? [o.depth,o.spin,o.rule] : [])]);
  const encode = numbers => numbers.map(i => alphabet[i]).join('');
  return (p.three?'KB2.':'KB1.')+p.duration+'.'+encode([...head,...data])+'.'+encodeURIComponent(p.title.trim());
}

export function readProject(code) {
  const invalid = 'Invalid game code. Copy the entire game code and try again.';
  if(typeof code!=='string'||code.length>maxProjectLength) throw Error(invalid);
  if(code.trim().startsWith('KB3.')) {
    try {return unpackScene(code.trim())} catch {throw Error(invalid)}
  }
  if(code.length>512) throw Error(invalid);
  const match = /^KB([12])\.(\d{2,3})\.([a-zA-Z0-9_-]+)\.(.+)$/.exec(code.trim());
  if (!match) throw Error(invalid);
  const three = match[1]==='2', stride = three?9:6;
  const [scene,action,speed,...data] = [...match[3]].map(c => alphabet.indexOf(c));
  const settings = three ? {three,gravity:data.shift(),combo:data.shift()} : {};
  if (data.length%stride || data.length>stride*(three?stage3D.limit:objectLimit)) throw Error(invalid);
  const objects = [];
  for (let i=0;i<data.length;i+=stride) {
    const [kind,x,y,size,value,move,depth,spin,rule] = data.slice(i,i+stride);
    objects.push({kind,x,y,size,points:studioScores[value],move,...(three?{depth,spin,rule}:{})});
  }
  try {
    return checkProject({title:decodeURIComponent(match[4]), duration:Number(match[2]),scene,action,speed,objects,...settings});
  } catch { throw Error(invalid) }
}

export const landscapes = [
  ['#20134d','#8a58ca',0xc68af5,0x865ac4,0x543599,0x35276e,0x221945,'#ffa0dd','#eb8dff'],
  ['#073458','#29bfb7',0x93f1df,0x50c8c6,0x238fa6,0x10618a,0x10345a,'#b3fff2','#63edff'],
  ['#79386b','#ff9861',0xffd077,0xeb8061,0xc35465,0x79396a,0x412654,'#ffe4af','#ff9f67']
];
const orb = (x,y,radius,color,glow=0) => ({type:'circle',x,y,radius,color,glow});
const polygon = faces => ({type:'mesh',x:0,y:0,faces});


export function studioSky(scene,aspect) {
  const [,,sky,light,far,near,front,sun,shine] = landscapes[scene];
  const out = [], stars = [];
  const rand = n => Math.abs(Math.sin(n*31.39)*923.7)%1;
  for (let i=1;i<=98;i++) {
    const x=rand(i), y=rand(i+200)*.82;
    const r = i%7 ? .001+rand(i+50)*.002 : .006+rand(i+50)*.006;
    const w = r/aspect;
    stars.push([i%3 ? 0xbeb9fa : 0xfff7df, x-w,y, x-w*.2,y-r*.24, x,y-r*1.4, x+w*.2,y-r*.24,
      x+w,y, x+w*.2,y+r*.24, x,y+r*1.4, x-w*.2,y+r*.24]);
  }
  out.push(polygon(stars));
  const x=.77,y=.25;
  out.push(orb(x,y,.14,shine,.13),orb(x,y,.134,sun));
  if (scene === 0) {
    out.push(orb(x+.011/aspect,y+.01,.122,'#cc74e9'),orb(x+.025/aspect,y+.025,.104,'#a05bdd'));
    const bands = [];
    for (const [start,end,width,color] of [[-.114,.105,.008,0xe289ed],[-.075,.116,.02,0xc875e4],[-.038,.125,.006,0xe594ed]]) {
      const u=x+start/aspect,v=x+end/aspect,h=y+.046+start*.5;
      bands.push([color,u,h,v,h-.038,v,h-.038+width,u,h+width]);
    }
    for(let i=0;i<48;i++) {
      const a=i*Math.PI/48, b=(i+1)*Math.PI/48;
      const point=(angle,r)=>[x+r*Math.cos(angle)/aspect,y+r*(.21*Math.sin(angle)-.29*Math.cos(angle))];
      bands.push([0xffb6d6,...point(a,.187),...point(b,.187),...point(b,.226),...point(a,.226)]);
      bands.push([0xffedef,...point(a,.22),...point(b,.22),...point(b,.226),...point(a,.226)]);
    }
    out.push(polygon(bands));
    out.push(orb(.115,.32,.036,'#9775ee',.024),orb(.121,.33,.03,'#6755ca'));
  }
  const hills = [];
  for(let i=0;i<8;i++) {
    const u=rand(i+5),v=.54+rand(i+90)*.24;
    hills.push([sky,u-.08,v,u,v-.01,u+.09,v,u+.03,v+.003]);
  }
  for (const [idx,color] of [light,far,near,front].entries()) {
    const path = [color,0,1];
    for(let i=0;i<=20;i++) {
      const u=i/20, v=.59+idx*.096+Math.sin(u*Math.PI)*.14 - rand(i+4+idx*40)*.14;
      path.push(u,v);
      if(idx>1 && i>0 && i<20) {
        for(let j=0;j<4;j++) {
          const h=(.035+rand(i*7+j+idx)*.12)*(Math.abs(u-.5)*1.8+.15);
          const w=h*.22/aspect, cx=u+(j-2)*.012;
          hills.push([color,cx-w,v+.08,cx,v-h,cx+w,v+.08]);
        }
      }
    }
    path.push(1,1);
    hills.push(path);
  }
  out.push(polygon(hills));
  return out;
}

const jewel = {
  vertices:[[0,-1,0],[.82,-.2,0],[0,.01,.75],[-.82,-.2,0],[0,-.15,-.72],[0,1,0]],
  faces:[[0x77ffff,0,1,2],[0x33d3fc,0,2,3],[0xd6ffff,0,3,4],[0x4af4ff,0,4,1],
    [0x05d6dc,5,2,1],[0x2783ff,5,3,2],[0x138bff,5,4,3],[0x19e5fd,5,1,4]]
};

export function studioPiece(kind,x,y,r,view,time=0) {
  const a = view.aspect, shapes = [], faces = [];
  const point = (u,v) => [x+u*r/a,y+v*r];
  const disk = (u,v,s,c,g=0) => shapes.push(orb(...point(u,v),s*r,c,g*r));
  const colors = ['#ffbd29','#4df7ff','#71a5ff','#ff4288','#ffbe35','#ff516a'];
  disk(0,0,kind===1 ? .38 : .59,colors[kind],.62);
  if (kind === 1) {
    shapes.push(view.mesh(jewel,{x,y,z:0,radius:r,pitch:.07,yaw:.25+time*1.65}));
  } else if (kind === 0 || kind === 3) {
    const star = kind === 0;
    const path = star ? Array.from({length:10},(_,i) => {
      const t=i*Math.PI/5-.12, d=i%2 ? .54 : 1;
      return [Math.sin(t)*d,-Math.cos(t)*d];
    }) : [[0,-.52],[.26,-.81],[.62,-.81],[.91,-.54],[.94,-.13],[.77,.23],[0,.92],[-.77,.23],[-.94,-.13],[-.91,-.54],[-.62,-.81],[-.26,-.81]];
    const edge = (scale,dy) => path.flatMap(([u,v]) => point(u*scale,v*scale+dy));
    faces.push([star?0xdf6914:0xae215b,...edge(1.03,.09)],[star?0xfff0a9:0xffaccb,...edge(1,0)]);
    for (let i=0;i<path.length;i++) {
      const [u,v] = path[i], [s,t] = path[(i+1)%path.length];
      const palette = star ? [0xffe750,0xffb019,0xffd02e,0xff9011,0xffbc1e] : [0xff809f,0xff4e88,0xeb2365,0xff3c78,0xff6086];
      faces.push([palette[i%5],...point(-.12,-.14),...point(u*.88,v*.88),...point(s*.88,t*.88)]);
    }
    shapes.push(polygon(faces));
    disk(-.28,-.26,.085,'#fff9cf');
  } else if (kind === 5) {
    for(let i=0;i<10;i++) {
      const t=i*Math.PI/5;
      const spike=(s,d)=>point(Math.sin(t+s)*d,Math.cos(t+s)*d);
      faces.push([0xff6878,...spike(-.23,.61),...spike(0,1.06),...spike(.23,.61)]);
    }
    shapes.push(polygon(faces));
    disk(0,0,.79,'#fa5372');disk(0,0,.68,'#281d48');disk(-.1,-.13,.49,'#443969');
    for(const d of [-1,1]) {
      shapes.push(polygon([[0xff7781,...point(.15*d,-.03),...point(.47*d,-.2),...point(.41*d,.11),...point(.18*d,.17)]]));
    }
  } else {
    const coin=kind===4;
    disk(0,.05,1,coin?'#e77c14':'#576fff');disk(0,0,.96,coin?'#fff290':'#8feaff');
    disk(0,0,.8,coin?'#ee8716':'#518afa');disk(0,.06,.73,coin?'#ffcd21':'#80aaff');
    if (coin) shapes.push(polygon([[0xfff3b1,...point(0,-.55),...point(.3,0),...point(0,.52),...point(-.3,0)]]));
    disk(-.36,-.4,.16,'#ffffff');disk(-.56,-.12,.06,'#ffffff');
  }
  return shapes;
}

export function projectGame(id, code) {
  const p = readProject(code);
  if(p.roam) return world3D.game(id,p,landscapes[p.scene].slice(0,2));
  if(p.three) return stage3D.game(id,p,landscapes[p.scene].slice(0,2),studioSky);
  const clamp = (x,low,high) => Math.min(high,Math.max(low,x));
  const action = studioActions[p.action];
  const hazards = p.objects.some(o => o.points<0);
  const hint = ['Touch targets with either hand.', 'Sweep either hand across targets.',
    'Aim at a target and reach forward.', 'Pinch your thumb and index finger over a target.'][p.action];
  let backdrop, ratio;
  return {
    id, title:p.title, duration:p.duration, background:landscapes[p.scene].slice(0,2),
    decorations:false, smoothSwipes:p.action===1,
    handTracking:p.action===3?'pinch':p.action===1?'palm':'none',
    description:action+' to score.'+(hazards?' Avoid red rings.':''),
    instructions:hint+(hazards?' Avoid targets with red rings.':'')+
      (p.action===1?' Swipe with a mouse or finger to practice.':' Use touch or mouse to practice.'),
    create() {
      return {time:0,objects:p.objects.map((o,i)=>({...o,x:o.x/64,y:o.y/64,r:o.size/100,
        dx:i%2?-1:1,dy:i%3?-1:1,cool:0})),bursts:[]};
    },
    update(state,{dt,pose,aspect,hits,swipes,palmSwipes,random}) {
      state.time+=dt;
      state.bursts=state.bursts.filter(b=>(b.life-=dt)>0);
      for (const [i,o] of state.objects.entries()) {
        const speed=p.speed*.053*dt;
        const mx=Math.min(.45,o.r/aspect);
        if(o.cool>0) {
          o.cool-=dt;
          if(o.cool<=0) {
            o.x=mx+random()*(1-2*mx);
            o.y=o.move===2 ? -o.r : o.r+random()*(1-2*o.r);
          }
          continue;
        }
        if(o.move===1) {
          o.x+=o.dx*speed*.4;
          o.y=p.objects[i].y/64+Math.sin(state.time*p.speed*.35+i)*.045;
        }
        if(o.move===2) {
          o.y+=speed;
          if(o.y>1+o.r) { o.y=-o.r; o.x=mx+random()*(1-2*mx) }
        }
        if(o.move===3) { o.x+=o.dx*speed/aspect; o.y+=o.dy*speed*.75 }
        if(o.x<mx || o.x>1-mx) { o.dx=o.x<mx?1:-1; o.x=clamp(o.x,mx,1-mx) }
        if(o.move!==2 && (o.y<o.r || o.y>1-o.r)) { o.dy=o.y<o.r?1:-1;o.y=clamp(o.y,o.r,1-o.r) }
        if(o.y<0 || o.y>1) continue;
        const inside = j => j && Math.hypot((j.x-o.x)*aspect,j.y-o.y)<=o.r;
        let hit = hits(o,o.r);
        if(p.action===1) hit=[...swipes,...palmSwipes].some(s=>s.length>.004 && s.crosses(o,o.r));
        if(p.action===2 && pose?.depth) hit=pose.joints.some((j,k)=>(k===15 || k===16) && inside(j) && j.z!=null && j.z<-.45);
        if(p.action===3 && pose && (pose.depth || pose.hands.length)) hit=pose.hands.some(h=>h.pinching && (inside(h.joints[8]) || inside(h.palm) || inside(pose.joints[h.id])));
        if(!hit) continue;
        state.score+=o.points;
        o.cool=.45;
        state.bursts.push({x:o.x,y:o.y,points:o.points,life:.45});
      }
    },
    draw(state,view) {
      if (ratio!==view.aspect) { ratio=view.aspect;backdrop=studioSky(p.scene,ratio) }
      const out=backdrop.slice();
      for (const o of state.objects) {
        if(o.cool>0) continue;
        if (o.points<0) out.push({type:'ring',x:o.x,y:o.y,radius:o.r*1.14,progress:1,color:'#ff597c',glow:.018});
        out.push(...studioPiece(o.kind,o.x,o.y,o.r,view,state.time));
      }
      for (const b of state.bursts) {
        const color=b.points<0?'#ff8799':'#fff5a9';
        out.push({type:'ring',x:b.x,y:b.y,radius:.13-b.life*.19,color,progress:b.life/.45},
          {type:'label',text:(b.points>0?'+':'')+b.points,x:b.x,y:Math.max(.058,b.y-.15+b.life*.28),height:.062,color});
      }
      return out;
    }
  };
}
