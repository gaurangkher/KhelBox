// A sunset orchard. Sweep through the harvest before it falls into the valley.
const tau = 2 * Math.PI;
const fruits = [
  {peel: 0x60cc52, stripe: 0x23895a, pulp: 0xfc4061, pith: 0xe6ffb7, juice: '#ff6b8a'},
  {peel: 0xff8c17, stripe: 0xffad21, pulp: 0xffab1c, pith: 0xffefad, juice: '#ffbc28'},
  {peel: 0xf32d56, stripe: 0xfc4250, pulp: 0xffdf90, pith: 0xffb453, juice: '#ff6481'}
];

// Revolve the rind around Y. Cut pieces start with concentric rings of exposed flesh.
function fruitModel(kind, cut) {
  const palette = fruits[kind];
  const vertices = [], faces = [];
  const sides = 16;
  function ring(y, width, paint) {
    const base = vertices.length;
    for (let i = 0; i < sides; i++) {
      const angle = i*tau/sides;
      vertices.push([Math.cos(angle)*width, y, Math.sin(angle)*width]);
    }
    if (!base) return;
    for (let i = 0; i < sides; i++) {
      const a = base + i, b = base + (i+1)%sides;
      const color = typeof paint === 'function' ? paint(i) : paint;
      faces.push(width === 0 ? [color, a-sides, a, b-sides] : [color, a-sides, a, b, b-sides]);
    }
  }
  if (cut) {
    ring(-.025, 0);
    ring(-.022, .19, palette.pith);
    ring(-.016, .68, i => kind === 1 && i%2 ? 0xffcd49 : palette.pulp);
    ring(-.01, .89, palette.pulp);
    ring(0, 1, palette.pith);
    if (kind !== 1) {
      for (let i = 0; i < 6; i++) {
        const a = i*tau/6, x = Math.cos(a), z = Math.sin(a), n = vertices.length;
        const r = kind === 0 ? .56 : .32;
        vertices.push([x*(r-.1),-.03,z*(r-.1)], [x*r+z*.06,-.03,z*r-x*.06],
          [x*(r+.085),-.03,z*(r+.085)], [x*r-z*.06,-.03,z*r+x*.06]);
        faces.push([0x421f34,n,n+1,n+2,n+3]);
      }
    }
  }
  for (let j = cut ? 5 : 0; j <= 8; j++) {
    const t = j*Math.PI/8;
    const y = kind === 2 ? [-.73,-.88,-.79,-.49,-.06,.34,.65,.82,.75][j] : -Math.cos(t);
    const width = j === 8 ? 0 : Math.sin(t)*(kind === 2 ? 1-.16*Math.sin(t-Math.PI/2) : 1);
    ring(y, width, i => (kind === 0 ? i%2 : i%5 === 0) ? palette.stripe : palette.peel);
  }
  if (!cut && kind !== 0) {
    const n = vertices.length;
    vertices.push([-.05,-.73,0],[.05,-.73,0],[.16,-1.28,0],[.08,-1.29,0],
      [.08,-1.06,0],[.38,-1.4,.03],[.89,-1.39,0],[.56,-1.07,0],[.43,-1.19,-.18]);
    const leaf = [[0x67392a,0,1,2,3],[0x43b94a,4,5,6,8],[0x97e747,4,8,6,7]];
    for (const [color,...indices] of leaf) {
      const face = indices.map(i => i+n);
      faces.push([color,...face], [color,...face.reverse()]);
    }
  }
  return {vertices, faces};
}

const whole = fruits.map((_, i) => fruitModel(i, false));
const halves = fruits.map((_, i) => fruitModel(i, true));
const circle = (x, y, radius, color, glow = 0) => ({type:'circle', x, y, radius, color, glow});
const flat = faces => ({type:'mesh', x:0, y:0, faces});

function valley(time, aspect) {
  const sky = [circle(.76,.28,.116,'#ffdb96',.12), circle(.76,.28,.103,'#fff3c4')];
  // High clouds slide at a different speed from the distant ridge.
  for (let i = 0; i < 6; i++) {
    const x = (i*.39 + time*.008)%1.4 - .2, y = .12 + (i*13%6)*.073;
    sky.push({type:'ellipse',x,y,width:.28,height:.011,color:'#ffbeb0'},
      {type:'ellipse',x:x+.035,y:y-.013,width:.14,height:.019,color:'#ffbeb0'});
  }
  const hills = [
    [0xbd7091, 0,.52, .12,.42, .25,.57, .4,.49, .57,.62, .74,.46, .86,.53, 1,.39, 1,1, 0,1],
    [0xce7896, .12,.42, .25,.57, .09,.61],
    [0xd47b96, .4,.49, .57,.62, .39,.64],
    [0xdf8290, .74,.46, .86,.53, .69,.67],
    [0x854c83, 0,.46, .18,.62, .32,.54, .57,.7, .72,.58, .8,.62, 1,.49, 1,1, 0,1],
    [0x9b5687, .32,.54, .36,.68, .57,.7],
    [0x754279, .72,.58, .69,.71, .82,.69],
    [0x563974, 0,.59, .19,.66, .28,.72, .45,.69, .62,.77, .85,.67, 1,.64, 1,1, 0,1],
    [0x39316a, 0,.76, 1,.76, 1,1, 0,1]
  ];
  for (let i = 0; i < 24; i++) {
    const x = .76 + Math.sin(i*19)*(.035 + .004*i) + .014*Math.cos(i + time);
    const y = .77 + i*.01, w = (.02+.04*Math.sin(i*13)**2)/aspect;
    hills.push([i%2 ? 0xfb9c89 : 0xc16d92, x-w,y, x+w,y, x+w*.7,y+.004, x-w*.8,y+.004]);
  }
  for (let i = 0; i < 18; i++) {
    const x = (i*.618 + time*.009)%1, y = .775 + (i*.113)%.22;
    hills.push([0x594379,x-.03,y,x+.03,y,x,y+.005]);
  }
  for (const side of [0, 1]) {
    const dir = side ? -1 : 1;
    hills.push([0x211e4b, side,.69, side+dir*.17,.83, side+dir*.22,.91, side+dir*.42,1, side,1]);
    for (let i = 0; i < 7; i++) {
      const x = side + dir*(.018+i*.035), y = .73 + i*.037;
      const width = (.056 - .004*i)/aspect;
      const height = .23 + .07*Math.sin(i*2.6+1) - .024*i;
      for (let k = 0; k < 3; k++) {
        const w = width*(1-k*.19), bottom = y-height*k*.265;
        hills.push([0x211e4b, x-w,bottom, x,bottom-height*.50, x+w,bottom]);
      }
    }
  }
  sky.push(flat(hills));
  for (let i = 0; i < 16; i++) {
    sky.push(circle((i*.618 + time*.007)%1, .94 - (i*.17 + time*.02)%.48,
      .0025+.0015*Math.cos(i+time*3), '#ffdf8b'));
  }
  return sky;
}

const gravity = 1.95;
function launch(state, random) {
  const count = state.wave % 3 === 1 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const lane = i/(count-1);
    const from = .09 + lane*.82 + (random()-.5)*.09;
    state.objects.push({
      kind: (state.wave+i)%3, x: from, y: 1.17 + i*.08, z: .32 + random()*.22,
      vx: (.5-from)*.55 + (random()-.5)*.15, vy: -1.73 - random()*.2, vz: -.34,
      radius: .112, pitch: -.35, yaw: i, roll: lane-.5, spin: 1.3 + random()*1.7
    });
  }
  state.wave++;
  state.next += 1.87 - Math.min(.48, state.wave*.025);
}

function split(state, fruit, swipe, aspect) {
  const angle = swipe.angle;
  for (const sign of [-1, 1]) {
    state.objects.push({...fruit, cut:true, pitch:0, roll:angle + (sign < 0 ? Math.PI : 0),
      vx:fruit.vx - sign*.38*Math.sin(angle)/aspect, vy:fruit.vy*.3 - .38 + sign*.38*Math.cos(angle),
      vz:sign*.22, spin:sign*2.2, life:1.05});
  }
  const {kind, x, y, z} = fruit;
  for (let i = 0; i < 14; i++) {
    const a = i*2.4, speed = .22 + i%5*.145;
    state.drops.push({x,y,z, vx:Math.cos(a)*speed/aspect, vy:Math.sin(a)*speed-.18,
      life:.34 + i%4*.07, color:i%3 ? fruits[kind].juice : '#fff0b3'});
  }
  state.chain = state.comboTime > 0 ? state.chain+1 : 1;
  state.comboTime = .75;
  state.sliced++;
  const points = 10 + 5*(state.chain-1);
  state.score += points;
  state.popups.push({x,y,z,life:.72,text:state.chain > 1 ? state.chain+'×  +'+points : '+'+points});
}

export default {
  title: 'Sky Harvest',
  description: 'Swipe through flying fruit. Chain cuts for bonus points.',
  instructions: 'Sweep your hand, finger or mouse through the fruit. Link quick cuts for a combo!',
  background: ['#6746ac', '#ff9775'],
  decorations: false,
  duration: 45,

  create(random) {
    const state = {time:0, wave:0, next:0, chain:0, comboTime:0, sliced:0,
      objects:[], drops:[], trails:[], popups:[]};
    launch(state, random);
    return state;
  },

  update(state, {dt, swipes, aspect, view, random}) {
    state.time += dt;
    state.next -= dt;
    state.comboTime -= dt;
    if (state.next <= 0) launch(state, random);
    for (const key of ['drops', 'trails', 'popups']) {
      state[key] = state[key].filter(item => (item.life -= dt) > 0);
    }
    for (const drop of state.drops) {
      drop.x += drop.vx*dt;
      drop.y += drop.vy*dt;
      drop.vy += gravity*dt;
    }
    // Combine small, high-frequency pointer samples without joining separate wrists.
    const travel = new Map();
    for (const {from, to, angle, length} of swipes) {
      travel.set(to.id, (travel.get(to.id) ?? 0) + length);
      if (length > .001) state.trails.push({from, to, angle, life:.18});
    }
    const cuts = swipes.filter(s => travel.get(s.to.id) >= Math.max(.005, dt*.3));
    const flying = state.objects;
    state.objects = [];
    for (const obj of flying) {
      obj.x += obj.vx*dt;
      obj.y += obj.vy*dt + .5*gravity*dt*dt;
      obj.vy += gravity*dt;
      obj.z += obj.vz*dt;
      obj.roll += obj.spin*dt*.48;
      obj.yaw += obj.spin*dt;
      obj.pitch += (obj.cut ? 3.5 : .45)*dt;
      if (obj.cut) obj.life -= dt;
      if ((obj.y > 1.35 && obj.vy > 0) || obj.life <= 0) continue;
      const target = view.project(obj);
      const swipe = !obj.cut && target.y < 1 && target.y > 0 &&
        cuts.find(s => s.crosses(target, target.radius));
      if (swipe) split(state, obj, swipe, aspect);
      else state.objects.push(obj);
    }
  },

  draw(state, view) {
    const shapes = valley(state.time, view.aspect);
    const ordered = [...state.objects].sort((a,b) => b.z-a.z);
    for (const obj of ordered) {
      const mesh = view.mesh((obj.cut ? halves : whole)[obj.kind], obj);
      shapes.push(mesh);
    }
    for (const drop of state.drops) {
      const p = view.project(drop);
      shapes.push(circle(p.x, p.y, .024*drop.life, drop.color));
    }
    const trails = [];
    for (const {from, to, angle, life} of state.trails) {
      const w = life*.095, dx = Math.sin(angle)*w/view.aspect, dy = -Math.cos(angle)*w;
      trails.push([0x5ef8ea,from.x-dx,from.y-dy,to.x-dx,to.y-dy,to.x+dx,to.y+dy,from.x+dx,from.y+dy],
        [0xffffff,from.x-dx*.4,from.y-dy*.4,to.x-dx*.4,to.y-dy*.4,to.x+dx*.4,to.y+dy*.4,from.x+dx*.4,from.y+dy*.4]);
    }
    if (trails.length) shapes.push(flat(trails));
    for (const popup of state.popups) {
      const p = view.project(popup);
      shapes.push({type:'label', x:p.x, y:Math.max(.07,p.y-.22+popup.life*.16), height:.064,
        text:popup.text, color:'#fff8bf'});
    }
    return shapes;
  },

  finish({sliced, score}) {
    return `You scored ${score} points with ${sliced} ${sliced === 1 ? "cut" : "cuts"}. Try a longer chain!`;
  }
};
