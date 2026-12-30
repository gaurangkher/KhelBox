// Shared low-poly models, slicing physics and hand trails for the arcade and Studio.
export const harvest3D = (() => {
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


  function splitFruit(state, fruit, swipe, aspect) {
    const angle = swipe.angle;
    if(fruit.kind<6) for (const sign of [-1, 1]) {
      state.objects.push({...fruit, cut:true, pitch:0, roll:angle + (sign < 0 ? Math.PI : 0),
        vx:fruit.vx - sign*.38*Math.sin(angle)/aspect, vy:fruit.vy*.3 - .38 + sign*.38*Math.cos(angle),
        vz:sign*.22, spin:sign*2.2, life:1.05});
    }
    const {kind, x, y, z} = fruit;
    for (let i = 0; i < 14; i++) {
      const a = i*2.4, speed = .22 + i%5*.145;
      state.drops.push({x,y,z, vx:Math.cos(a)*speed/aspect, vy:Math.sin(a)*speed-.18,
        life:.34 + i%4*.07, color:i%3 ? fruits[kind]?.juice ?? '#54f5ff' : '#fff0b3'});
    }
  }

  const mint = {rgb:0x5ef8ea, color:'#5ef8ea'};
  const gold = {rgb:0xffcf52, color:'#ffcf52'};
  const blade = id => id === 16 ? gold : mint;

  // Depth is measured from the shoulders in shoulder widths. Keep ordinary
  // sideways cuts playable, and give an extended hand a wider cutting edge.
  function reach(p) {
    return p.z == null ? 0 : .045 * Math.min(1, Math.max(0, -p.z/.8));
  }

  function slicePaths(state, {dt, swipes, palmSwipes, pose, points}) {
    state.blades = pose ? points.map(wrist => ({
      wrist, palm:pose.hands.find(hand => hand.id === wrist.id)?.palm
    })) : [];
    const cuts = [];
    // A touch flick can consist of many tiny pointer events in one draw.
    const travel = new Map();
    if (!pose) {
      for (const {to,length} of swipes) travel.set(to.id, (travel.get(to.id) ?? 0) + length);
    }
    for (const paths of [palmSwipes, swipes]) {
      for (const swipe of paths) {
        const {from,to,angle} = swipe;
        // Camera timing can be very different from the display. Test each
        // filtered sample separately so a burst of tiny wobbles can't score.
        const length = pose ? swipe.length : travel.get(to.id);
        const minimum = pose ? Math.max(.012, (swipe.interval ?? dt)*.18) : Math.max(.005, dt*.3);
        if (length < minimum) continue;
        const extra = pose ? (reach(from)+reach(to))/2 : 0;
        cuts.push({swipe, extra});
        const color = pose ? blade(to.id).rgb : mint.rgb;
        state.trails.push({from, to, angle, color, extra, life:.18});
      }
    }
    return cuts;
  }

  function ribbon(faces, from, to, angle, width, color, aspect) {
    for (const [paint,w] of [[color,width],[0xffffff,width*.35]]) {
      const dx = Math.sin(angle)*w/aspect, dy = -Math.cos(angle)*w;
      faces.push([paint,from.x-dx,from.y-dy,to.x-dx,to.y-dy,to.x+dx,to.y+dy,from.x+dx,from.y+dy]);
    }
  }


  function drawEffects(state, view, shapes) {
    for (const drop of state.drops) {
      const p = view.project(drop);
      shapes.push(circle(p.x, p.y, .024*drop.life, drop.color));
    }
    const trails = [];
    for (const {from, to, angle, life, color, extra} of state.trails) {
      ribbon(trails, from, to, angle, life*(.095 + extra*2), color, view.aspect);
    }
    if (trails.length) shapes.push(flat(trails));
    for (const {wrist,palm} of state.blades) {
      const {color,rgb} = blade(wrist.id);
      const tip = palm ?? wrist;
      const boost = reach(tip);
      if (palm) {
        const link = [], angle = Math.atan2(palm.y-wrist.y,(palm.x-wrist.x)*view.aspect);
        ribbon(link,wrist,palm,angle,.012,rgb,view.aspect);
        shapes.push(flat(link),circle(palm.x,palm.y,.018,color,.03),circle(palm.x,palm.y,.009,'#ffffff'));
      }
      shapes.push({type:'ring',x:tip.x,y:tip.y,radius:.042+boost*.55,color,progress:1,glow:.012+boost*.3});
    }
    for (const popup of state.popups) {
      const p = view.project(popup);
      shapes.push({type:'label', x:p.x, y:Math.max(.07,p.y-.22+popup.life*.16), height:.064,
        text:popup.text, color:'#fff8bf'});
    }
  }
  return {whole, halves, valley, splitFruit, slicePaths, drawEffects};
})();
