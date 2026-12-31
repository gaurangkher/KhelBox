// Shared low-poly models, slicing physics and hand trails for the arcade and Studio.
export const harvest3D = (() => {
  const tau = 2 * Math.PI;
  const fruits = [
    {peel: 0x4da843, stripe: 0x1e6b3a, pulp: 0xf43f5e, pith: 0xe8f7c8, juice: '#ff6b8a'},
    {peel: 0xf07d0a, stripe: 0xff9e1b, pulp: 0xffa51f, pith: 0xfff0c0, juice: '#ffbc28'},
    {peel: 0xd92344, stripe: 0xf43f5e, pulp: 0xffd9d2, pith: 0xffb3a0, juice: '#ff6481'},
    {peel: 0xc22430, stripe: 0xe8452c, pulp: 0xfff3d6, pith: 0xf7e3ac, juice: '#ffd9a0'},
    {peel: 0xf2c618, stripe: 0xffd93b, pulp: 0xffe873, pith: 0xfff6c8, juice: '#ffe873'},
    {peel: 0xff9e5e, stripe: 0xf96d6d, pulp: 0xffc46b, pith: 0xffe0b3, juice: '#ffb26b'}
  ];
  const shade = (rgb, f) => {
    const c = v => Math.max(0, Math.min(255, Math.round(v * f)));
    return c(rgb >> 16) * 65536 + c((rgb >> 8) & 255) * 256 + c(rgb & 255);
  };
  const mix = (a, b, t) => {
    const c = shift => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
    return c(16) * 65536 + c(8) * 256 + c(0);
  };
  // Deterministic per-face variation so peel reads as texture, not flat fill.
  const hash = (i, j, kind) => {
    let n = (i * 374761393 + j * 668265263 + kind * 974634211) >>> 0;
    n = (n ^ (n >> 13)) * 1274126177 >>> 0;
    return ((n ^ (n >> 16)) >>> 0) / 4294967296;
  };

  // Revolve the rind around Y with a per-fruit profile. Cut pieces start
  // with concentric rings of exposed flesh, segment walls and seeds.
  function fruitModel(kind, cut) {
    const palette = fruits[kind];
    const vertices = [], faces = [];
    const sides = 22, steps = 11;
    function ring(y, width, paint) {
      const base = vertices.length;
      for (let i = 0; i < sides; i++) {
        const angle = i * tau / sides;
        vertices.push([Math.cos(angle) * width, y, Math.sin(angle) * width]);
      }
      if (!base) return;
      for (let i = 0; i < sides; i++) {
        const a = base + i, b = base + (i + 1) % sides;
        const color = typeof paint === 'function' ? paint(i) : paint;
        faces.push(width === 0 ? [color, a - sides, a, b - sides]
          : [color, a - sides, a, b, b - sides]);
      }
    }
    function profile(t) {
      // t: 0 at the top pole (y negative is up), 1 at the bottom.
      const s = Math.sin(t * Math.PI), c = -Math.cos(t * Math.PI);
      switch (kind) {
        case 2: // strawberry: pointed bottom, broad shoulders
          return [-.75 + t * 1.7, Math.pow(Math.sin(Math.PI * (.14 + .86 * t)), .8)];
        case 4: // lemon: pointed ends
          return [c * 1.12, Math.pow(s, 1.35)];
        case 3: // apple: dimpled top, wider shoulders
          return [c * .92 + .08 * Math.exp(-(t ** 2) / .004),
            s * (1 + .07 * Math.sin(t * Math.PI * .9))];
        case 5: // peach: soft sphere with a crease handled in paint
          return [c * .96, s * .98];
        case 0: // watermelon: elongated
          return [c * 1.08, s * .94];
        default: // orange: near sphere, slightly flattened
          return [c * .94, s];
      }
    }
    function peelPaint(j) {
      return i => {
        const angle = i / sides, grain = .96 + hash(i, j, kind) * .08;
        switch (kind) {
          case 0: { // wavy dark stripes over green
            const stripe = Math.sin(angle * tau * 7 + Math.sin(j * .7) * .8) > .25;
            return shade(stripe ? palette.stripe : palette.peel, grain);
          }
          case 1: // dimpled orange peel
            return shade(hash(i, j, 9) < .1 ? 0xe06f08 : palette.peel, grain);
          case 2: // strawberry shading toward the tip
            return shade(mix(palette.peel, 0xff7a59, j / steps * .35), grain);
          case 3: // apple blush
            return shade(mix(palette.peel, palette.stripe,
              .5 + .5 * Math.sin(angle * tau + 1.2)), grain);
          case 4:
            return shade(hash(i, j, 9) < .1 ? 0xe0ae0e : palette.peel, grain);
          default: { // peach blush + crease
            const crease = Math.abs(((angle + .5) % 1) - .5) > .47 ? .82 : 1;
            return shade(mix(palette.peel, palette.stripe,
              .5 + .5 * Math.cos(angle * tau)), grain * crease);
          }
        }
      };
    }
    if (cut) {
      ring(-.03, 0);
      ring(-.027, .16, palette.pith);
      ring(-.02, .62, i => shade(palette.pulp, .94 + hash(i, 3, kind) * .12));
      ring(-.012, .88, i => shade(palette.pulp, .97 + hash(i, 5, kind) * .08));
      ring(0, 1, palette.pith);
      // Segment walls for citrus, seeds/pit for the rest.
      if (kind === 1 || kind === 4) {
        for (let k = 0; k < 8; k++) {
          const a = k * tau / 8, n = vertices.length;
          vertices.push([Math.cos(a) * .12, -.032, Math.sin(a) * .12],
            [Math.cos(a + .045) * .12, -.032, Math.sin(a + .045) * .12],
            [Math.cos(a + .045) * .9, -.032, Math.sin(a + .045) * .9],
            [Math.cos(a) * .9, -.032, Math.sin(a) * .9]);
          faces.push([palette.pith, n, n + 1, n + 2, n + 3], [palette.pith, n + 3, n + 2, n + 1, n]);
        }
      } else if (kind === 5) {
        const n = vertices.length;
        for (let i = 0; i < 10; i++) {
          const a = i * tau / 10;
          vertices.push([Math.cos(a) * .3, -.034, Math.sin(a) * .24]);
        }
        const pit = Array.from({length: 10}, (_, i) => n + i);
        faces.push([0x8a4b2a, ...pit], [0x8a4b2a, ...pit.reverse()]);
      } else {
        const count = kind === 0 ? 9 : 6, r = kind === 0 ? .55 : .34;
        for (let k = 0; k < count; k++) {
          const a = k * tau / count + .3, x = Math.cos(a), z = Math.sin(a), n = vertices.length;
          vertices.push([x * (r - .09), -.034, z * (r - .09)],
            [x * r + z * .05, -.034, z * r - x * .05],
            [x * (r + .08), -.034, z * (r + .08)],
            [x * r - z * .05, -.034, z * r + x * .05]);
          const seedColor = kind === 3 ? 0x5b3418 : 0x2b1a22;
          faces.push([seedColor, n, n + 1, n + 2, n + 3], [seedColor, n + 3, n + 2, n + 1, n]);
        }
      }
    }
    for (let j = cut ? steps / 2 : 0; j <= steps; j++) {
      const [y, width] = profile(j / steps);
      ring(j === steps ? y : y, j === steps ? 0 : width, peelPaint(j));
    }
    // Strawberry seeds sit on the surface; calyx and stems finish the top.
    if (!cut && kind === 2) {
      for (let j = 3; j < steps - 2; j += 2) {
        const [y, width] = profile(j / steps);
        for (let i = j % 4; i < sides; i += 4) {
          const a = i * tau / sides, n = vertices.length, r = width * 1.012;
          vertices.push([Math.cos(a) * r, y - .045, Math.sin(a) * r],
            [Math.cos(a + .05) * r, y, Math.sin(a + .05) * r],
            [Math.cos(a) * r, y + .045, Math.sin(a) * r],
            [Math.cos(a - .05) * r, y, Math.sin(a - .05) * r]);
          faces.push([0xffe9a8, n, n + 1, n + 2, n + 3], [0xffe9a8, n + 3, n + 2, n + 1, n]);
        }
      }
    }
    if (!cut && kind !== 0) {
      const top = profile(0)[0], n = vertices.length;
      vertices.push([-.045, top - .04, 0], [.045, top - .04, 0],
        [.13, top - .52, 0], [.07, top - .53, 0],
        [.07, top - .3, 0], [.28, top - .54, .03],
        [.58, top - .5, 0], [.4, top - .26, 0], [.3, top - .36, -.12]);
      const leaf = [[0x5b3a1e, 0, 1, 2, 3], [0x2f9e44, 4, 5, 6, 8], [0x69db7c, 4, 8, 6, 7]];
      for (const [color, ...indices] of leaf) {
        const face = indices.map(i => i + n);
        faces.push([color, ...face], [color, ...face.reverse()]);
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
