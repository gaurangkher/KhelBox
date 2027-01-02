"use strict";
// Camera faces +Z. Positions use board coordinates, local mesh units use board height.
function view3D(aspect) {
  const focal = 1.6;
  function project({x, y, z = 0, radius = 0}) {
    const scale = focal / (focal + z);
    return {x: .5 + (x - .5) * scale, y: .5 + (y - .5) * scale, radius: radius * scale};
  }

  // Models contain [x,y,z] vertices and [0xRRGGBB, ...indices] faces.
  // Outward winding lets us skip the back of each closed solid.
  function mesh({vertices, faces}, pose, twoSided=false) {
    const {x, y, z = 0, radius, pitch = 0, yaw = 0, roll = 0} = pose;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const transformed = vertices.map(([u, v, w]) => {
      const a = u*cy + w*sy, b = w*cy - u*sy;
      const c = v*cp - b*sp, d = v*sp + b*cp;
      const X = (x - .5)*aspect + (a*cr - c*sr)*radius;
      const Y = y - .5 + (a*sr + c*cr)*radius;
      const Z = focal + z + d*radius;
      return {X, Y, Z, px: .5 + X*focal/(Z*aspect), py: .5 + Y*focal/Z};
    });
    const visible = [];
    for (const [rgb, ...indices] of faces) {
      const a = transformed[indices[0]], b = transformed[indices[1]], c = transformed[indices[2]];
      const ux = b.X-a.X, uy = b.Y-a.Y, uz = b.Z-a.Z;
      const vx = c.X-a.X, vy = c.Y-a.Y, vz = c.Z-a.Z;
      const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
      const back = nx*a.X + ny*a.Y + nz*a.Z >= 0;
      if (back && !twoSided) continue;
      const norm = Math.hypot(nx, ny, nz)*(back?-1:1);
      if(!norm) continue;
      const light = Math.max(0, (-.46*nx - .71*ny - .53*nz)/norm);
      const gloss = Math.max(0, (-.26*nx - .42*ny - .87*nz)/norm) ** 28;
      const channel = (value, ambient) =>
        Math.min(255, Math.round(value*(.62 + .48*light) + ambient*(1-light) + 42*gloss));
      const color = channel(rgb>>16, 8)*65536 + channel((rgb>>8)&255, 3)*256 + channel(rgb&255, 23);
      const polygon = [color];
      let depth = 0;
      for (const index of indices) {
        const p = transformed[index];
        if (p.Z <= .01) break;
        depth += p.Z;
        polygon.push(Math.round(p.px*10000)/10000, Math.round(p.py*10000)/10000);
      }
      if (polygon.length === 1 + 2*indices.length) visible.push({depth: depth/indices.length, polygon});
    }
    visible.sort((a, b) => b.depth - a.depth);
    return {type: 'mesh', ...project(pose), faces: visible.map(item => item.polygon)};
  }

  return {aspect, project, mesh};
}

// Measure the entire sweep, even when a fast wrist skips over a target between poses.
function sweep(from, to, aspect) {
  const dx = (to.x - from.x)*aspect, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return {
    from, to, length, angle: Math.atan2(dy, dx),
    crosses({x, y}, radius) {
      if (!length) return false;
      const u = (x - from.x)*aspect, v = y - from.y;
      const t = Math.min(1, Math.max(0, (u*dx + v*dy)/(length*length)));
      return Math.hypot(u - dx*t, v - dy*t) <= radius;
    }
  };
}
// Image coordinates are already mirrored by the camera adapter. World positions
// use the same X direction, Y down and Z away from the camera, in estimated meters.
const distance3 = (a,b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
const usable = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.confidence >= .55;
function worldPoint(p) {
  return [p.wx,p.wy,p.wz].every(Number.isFinite) ? {x:p.wx, y:p.wy, z:p.wz} : null;
}

function cameraJoints(result, mirror = true, isHand = false) {
  return (result?.landmarks ?? []).map((points, index) => points.map((p, i) => {
    const w = result.worldLandmarks?.[index]?.[i];
    const joint = {x:mirror ? 1-p.x : p.x, y:p.y, z:p.z,
      confidence:isHand ? 1 : Math.min(p.visibility ?? 1, p.presence ?? 1)};
    if (w) Object.assign(joint, {wx:mirror ? -w.x : w.x, wy:w.y, wz:w.z});
    return joint;
  }));
}

// Associate in the image plane before assigning bodies to calibrated lanes.
// A hand cannot be reused, even when two players cross their arms.
function matchHands(bodies, handPoints, aspect) {
  if (!Array.isArray(handPoints)) return;
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 4/3;
  const distance = (a,b) => Math.hypot((a.x-b.x)*ratio, a.y-b.y);
  const candidates = [];
  for (const points of handPoints.slice(0,4)) {
    if (!Array.isArray(points) || points.length !== 21 || !usable(points[0])) continue;
    const matches = [];
    for (const body of bodies) {
      const reach = Math.min(.18, distance(body.points[11], body.points[12])*.65);
      for (const id of [15,16]) {
        const wrist = body.points[id];
        if (!usable(wrist)) continue;
        const error = distance(points[0], wrist);
        if (error <= reach) matches.push({body,id,points,error});
      }
    }
    matches.sort((a,b) => a.error-b.error);
    // An ambiguous match should temporarily lose finger control, not switch owners.
    if (matches.length && (!matches[1] || matches[1].error-matches[0].error > .012)) candidates.push(matches[0]);
  }
  for (const {body,id,points} of candidates.sort((a,b) => a.error-b.error)) {
    body.fingers ??= {};
    body.fingers[id] ??= points;
  }
}

// Midway between the wrist and the four knuckles. Curling the fingers should
// not drag the control point around, or make an open hand a requirement.
function palmCenter(id, joints) {
  const base = joints[0], knuckles = [5,9,13,17].map(i => joints[i]);
  if (!base || !knuckles.every(Boolean)) return null;
  const midpoint = key => base[key]/2 + knuckles.reduce((sum,p) => sum + p[key], 0)/8;
  const depth = base.z != null && knuckles.every(p => p.z != null);
  return {id, x:midpoint('x'), y:midpoint('y'), z:depth ? midpoint('z') : null};
}

function playerPose({points, fingers}, bounds) {
  const a = worldPoint(points[11]), b = worldPoint(points[12]);
  const width = a && b ? distance3(a,b) : 0;
  const depth = width > .05;
  function joint(p, world) {
    if (!usable(p)) return null;
    return {
      x:(p.x-bounds.left)/(bounds.right-bounds.left),
      y:(p.y-bounds.top)/(bounds.bottom-bounds.top),
      z:depth && world ? (world.z - (a.z+b.z)/2)/width : null,
      image:{x:p.x, y:p.y, z:Number.isFinite(p.z) ? p.z : null},
      confidence:p.confidence, world
    };
  }
  const joints = Array.from({length:33}, (_,i) => {
    const p = points[i];
    return usable(p) ? joint(p, worldPoint(p)) : null;
  });
  const hands = [];
  for (const id of [15,16]) {
    const raw = fingers?.[id];
    if (!raw || !joints[id]) continue;
    const anchor = joints[id].world, root = worldPoint(raw[0]);
    const digits = raw.map(p => {
      if (!usable(p)) return null;
      const local = worldPoint(p);
      // Hand and pose models have different origins. Align their wrist landmarks.
      const world = anchor && root && local ? {
        x:anchor.x + local.x-root.x, y:anchor.y + local.y-root.y, z:anchor.z + local.z-root.z
      } : null;
      return joint(p,world);
    });
    const [thumb,index,inner,outer] = [4,8,5,17].map(i => digits[i]?.world);
    const palm = inner && outer ? distance3(inner,outer) : 0;
    const pinch = thumb && index && palm > .01 ? distance3(thumb,index)/palm : null;
    hands.push({id, joints:digits, palm:palmCenter(id,digits), pinch, pinching:pinch !== null && pinch < .38});
  }
  return {joints, hands, depth, shoulderWidth:depth ? width : null};
}
// Shared low-poly models, slicing physics and hand trails for the arcade and Studio.
const harvest3D = (() => {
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


// The same scene drives the editing canvas, practice rounds and all arcade builds.
const stage3D = (() => {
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


// World coordinates are in metres on the ground. Map Y increases south.
const world3D=(()=>{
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



// All versions are data only. This module also runs in Apple TV's JavaScriptCore.
// KB2 adds gravity and combos, then depth, spin and action to each object.
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const studioKinds = ['Star','Gem','Bubble','Heart','Coin','Mine'];
const studioScenes = ['Galaxy','Lagoon','Sunset'];
const studioMoves = ['Still','Drift','Fall','Bounce'];
const studioActions = ['Touch','Swipe','Reach','Pinch'];
const studioScores = [-50,-25,-10,-5,1,5,10,15,20,25,50,100];
const objectLimit = 16;

// KB3 stores a small table of geometry once, even when a model is reused.
// Fixed-width fields keep the format portable to JSCore without binary APIs.
const maxProjectLength=49152;
function checkModels(models) {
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

function checkProject(p,draft=false) {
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

function projectCode(p) {
  checkProject(p);
  if(p.roam||p.models?.length) return packScene(p);
  const head = [p.scene,p.action,p.speed];
  if (p.three) head.push(p.gravity,p.combo);
  const data = p.objects.flatMap(o => [o.kind,o.x,o.y,o.size,studioScores.indexOf(o.points),o.move,
    ...(p.three ? [o.depth,o.spin,o.rule] : [])]);
  const encode = numbers => numbers.map(i => alphabet[i]).join('');
  return (p.three?'KB2.':'KB1.')+p.duration+'.'+encode([...head,...data])+'.'+encodeURIComponent(p.title.trim());
}

function readProject(code) {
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

const landscapes = [
  ['#20134d','#8a58ca',0xc68af5,0x865ac4,0x543599,0x35276e,0x221945,'#ffa0dd','#eb8dff'],
  ['#073458','#29bfb7',0x93f1df,0x50c8c6,0x238fa6,0x10618a,0x10345a,'#b3fff2','#63edff'],
  ['#79386b','#ff9861',0xffd077,0xeb8061,0xc35465,0x79396a,0x412654,'#ffe4af','#ff9f67']
];
const orb = (x,y,radius,color,glow=0) => ({type:'circle',x,y,radius,color,glow});
const polygon = faces => ({type:'mesh',x:0,y:0,faces});


function studioSky(scene,aspect) {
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

function studioPiece(kind,x,y,r,view,time=0) {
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

function projectGame(id, code) {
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




const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55;
function calibrate(points){
  const [a,b,l,r]=[11,12,15,16].map(i=>points[i]);
  if(![a,b,l,r].every(valid))return null;
  const span=Math.abs(l.x-r.x),shoulder=Math.abs(a.x-b.x);
  if(shoulder<.04||span<.25||span<1.65*shoulder||Math.abs(l.y-r.y)>.18)return null;
  const x=(l.x+r.x)/2,y=(a.y+b.y)/2;
  return {left:x-span*.57,right:x+span*.57,top:y-span*.48,bottom:y+span*.58};
}
function hands(points,cal){
  if(!cal)return [];
  return [15, 16].filter(id => valid(points[id])).map(id => ({
    id,
    x: clamp((points[id].x - cal.left)/(cal.right - cal.left), 0, 1),
    y: clamp((points[id].y - cal.top)/(cal.bottom - cal.top), 0, 1)
  }));
}

// One Euro filter: heavy smoothing at rest, almost none when moving fast,
// so jitter dies without the fixed lag of a plain low-pass. The filtered
// derivative doubles as the velocity used for render-time extrapolation.
function oneEuro(point, last, dt) {
  if (!last || !(dt > 0)) { point.vx = 0; point.vy = 0; return point }
  const alpha = cutoff => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  const aD = alpha(1);
  const dx = (point.x - last.x) / dt, dy = (point.y - last.y) / dt;
  point.vx = (last.vx ?? 0) + aD * (dx - (last.vx ?? 0));
  point.vy = (last.vy ?? 0) + aD * (dy - (last.vy ?? 0));
  // Adapt on raw speed so a fast swipe passes immediately; the filtered
  // derivative above is only for extrapolation.
  const speed = Math.min(Math.hypot(dx, dy), 6);
  let a = alpha(3 + 12 * speed);
  // Sub-centimetre board movement is mostly landmark jitter; damp it hard.
  const distance = Math.hypot(point.x - last.x, point.y - last.y);
  if (distance < .01) a *= .25 + .75 * distance / .01;
  // A genuine swipe crosses this in one sample; never make it wait.
  if (distance > .06) a = 1;
  point.x = last.x + a * (point.x - last.x);
  point.y = last.y + a * (point.y - last.y);
  return point;
}

// The camera can reorder detections every frame. Keep each score tied to a
// calibrated side, including when only the player on the right is visible.
function createTracker(onSample, onClear) {
  let slots = [], poses = [], lastLanes = [], lastSampleMs = 0, velocities = [];
  function observe(first, second, learning = false, handPoints = [], aspect, sampleMs = Date.now()) {
    const bodies = [first, second]
      .filter(p => Array.isArray(p) && p.length >= 33 && valid(p[11]) && valid(p[12]))
      .map(points => ({points, center: (points[11].x + points[12].x) / 2}))
      .sort((a, b) => a.center - b.center);

    // Do not let a second prediction of the same torso open another board.
    if (bodies.length === 2 && bodies[1].center - bodies[0].center < .16) bodies.pop();
    matchHands(bodies, handPoints, aspect);
    if (learning) {
      for (const body of bodies) {
        if (slots.length >= bodies.length) break;
        const bounds = calibrate(body.points);
        if (!bounds || slots.some(s => Math.abs(body.center - s.center) < .14)) continue;
        slots.push({center: body.center, bounds});
        slots.sort((a, b) => a.center - b.center);
      }
    }

    poses = slots.map(slot => {
      const nearest = bodies.slice().sort((a, b) =>
        Math.abs(a.center - slot.center) - Math.abs(b.center - slot.center))[0];
      if (!nearest) return null;
      const distance = Math.abs(nearest.center - slot.center);
      if (distance > .24 || slots.some(s => s !== slot && Math.abs(nearest.center - s.center) <= distance)) return null;
      return playerPose(nearest, slot.bounds);
    });
    const dt = lastSampleMs ? clamp((sampleMs - lastSampleMs) / 1000, 1/60, .3) : 0;
    const lanes = poses.map((pose, index) => [15,16].filter(id => pose?.joints[id]).map(id => {
      const {x,y,z} = pose.joints[id];
      const point = {id, x:clamp(x,0,1), y:clamp(y,0,1), z};
      // A stalled camera must not smear the first frame after the gap, and
      // calibration poses must not seed the filter for the round.
      const last = !learning && dt && dt < .3 ? lastLanes[index]?.find(q => q.id === id) : null;
      if (last) { last.vx = velocities[index]?.[id]?.vx ?? 0; last.vy = velocities[index]?.[id]?.vy ?? 0 }
      oneEuro(point, last, dt);
      (velocities[index] ??= {})[id] = {vx:point.vx ?? 0, vy:point.vy ?? 0};
      delete point.vx; delete point.vy;
      return point;
    }));
    if (learning) { lastLanes = []; lastSampleMs = 0; velocities = [] }
    else { lastLanes = lanes; lastSampleMs = sampleMs }
    if (learning) onClear?.();
    else onSample?.(lanes, poses, sampleMs);
    return {detected:bodies.length, lanes, visible:poses.map(Boolean), depth:poses.map(p => !!p?.depth),
      fingers:poses.map(p => p?.hands.length ?? 0)};
  }
  // Extrapolate the filtered lanes to render time, capped at 50 ms so a
  // stopped hand never sails past where it actually stopped. Callers pass
  // their render clock; the default matches Date.now-based sample times.
  function predict(nowMs) {
    if (nowMs == null) nowMs = lastSampleMs > 1e12 ? Date.now() : lastSampleMs;
    const horizon = clamp((nowMs - lastSampleMs) / 1000, 0, .05);
    if (!horizon) return lastLanes;
    return lastLanes.map((lane, index) => lane.map(p => {
      const vx = clamp(velocities[index]?.[p.id]?.vx ?? 0, -4, 4);
      const vy = clamp(velocities[index]?.[p.id]?.vy ?? 0, -4, 4);
      return {...p, x:clamp(p.x + vx * horizon, 0, 1), y:clamp(p.y + vy * horizon, 0, 1)};
    }));
  }
  return {observe, predict, get poses() { return poses },
    clear() { slots = []; poses = []; lastLanes = []; lastSampleMs = 0; velocities = []; onClear?.(); }};
}

// Give both boards the same sequence without coupling their game state or scores.
function sequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Each source has its own history. Losing a palm for a frame must never
// create a swipe between a wrist and a newly detected palm.
function collectSwipes(previous, input, aspect, path, interval) {
  const swipes = [];
  function track(p, i) {
    const id = p.id ?? i;
    const last = previous.get(id);
    if (last && (last.x !== p.x || last.y !== p.y)) {
      const swipe = sweep(last, p, aspect);
      if (interval != null) swipe.interval = interval;
      swipes.push(swipe);
    }
    previous.set(id, p);
  }
  path?.forEach(track);
  input.forEach(track);
  for (const id of previous.keys()) {
    if (!input.some((p, i) => (p.id ?? i) === id)) previous.delete(id);
  }
  return swipes;
}

function clearBoardInput(board) {
  board.previous.clear();
  board.previousPalms.clear();
  board.samples.length = 0;
  board.lastSample = null;
}

function queueMotion(board, wrists, pose, ms, aspect) {
  // Never connect an old position to a new one across a stalled camera.
  if (board.lastSample && (ms-board.lastSample.ms > 300 || ms < board.lastSample.ms)) {
    clearBoardInput(board);
  }
  const last = board.lastSample;
  const interval = last ? clamp((ms-last.ms)/1000, .012, .15) : 0;
  const palms = pose.hands.map(hand => hand.palm).filter(Boolean);
  for (const p of palms) {
    const previous = last?.palms.find(q => q.id === p.id);
    const z = p.z;
    oneEuro(p, previous, interval);
    if (z != null && previous?.z != null) p.z = previous.z + (z - previous.z) * .5;
  }
  board.lastSample = {wrists, palms, ms, interval};
  // Keep intermediate turns, including a complete out-and-back between draws.
  if (board.samples.length === 8) {
    board.samples.shift();
    board.previous.clear();
    board.previousPalms.clear();
  }
  board.samples.push(board.lastSample);
}

function createArcade(games, random = Math.random) {
  const metadata = ({id,title,description,instructions,duration,background,decorations,bodyTracking,smoothSwipes,roaming,hasModels,courses,handTracking}) =>
    ({id,title,description,instructions,duration,background,decorations,bodyTracking,smoothSwipes,roaming,hasModels,courses,
      // 'none' skips the hand model entirely, 'palm' runs it every frame for
      // palm swipes, 'pinch' runs it at half rate. Games that predate the
      // field keep the old always-on finger tracking.
      handTracking:['none','palm','pinch'].includes(handTracking) ? handTracking : 'pinch'});
  const catalog = games.map(metadata);
  const builtIn = games.length;
  games = games.slice();
  let game, boards, remaining, view, announce;
  const clearInput = () => boards?.forEach(board=>{
    clearBoardInput(board);
    game.clearInput?.(board.state);
  });
  const tracker = createTracker((lanes, poses, ms) => {
    if (!game?.smoothSwipes || remaining <= 0) return;
    boards.forEach((board,i) => {
      if (!poses[i] || !lanes[i].length) clearBoardInput(board);
      else queueMotion(board, lanes[i], poses[i], ms, view.aspect);
    });
  }, clearInput);

  function snapshot() {
    const playing = remaining > 0;
    const [{state}, other] = boards;
    const frame = {
      playing, remaining, score: state.score,
      shapes: playing ? game.draw(state, view) : [],
      message: playing ? '' : game.finish?.(state) ?? `You scored ${state.score} points. Play again!`
    };
    if (other) {
      const score = other.state.score;
      frame.second = {score, shapes: playing ? game.draw(other.state, view) : []};
      if (!playing) {
        const result = state.score === score ? 'Tie!' : `Player ${state.score > score ? 1 : 2} wins!`;
        frame.message = game.together?.(state,other.state) ?? `${result}  ${state.score} – ${score}`;
      }
    }
    if(announce)frame.voice=announce(boards.map(b=>b.state),playing);
    return frame;
  }

  return {
    catalog,
    tracker,
    addProject(id, code) {
      if (typeof id !== 'string' || !/^studio-[a-z0-9-]{1,48}$/.test(id)) throw Error('Invalid game ID');
      const next = projectGame(id,code);
      const index = games.findIndex(g => g.id===id);
      if (index>=0 && index<builtIn) throw Error('Reserved game ID');
      const slot = index<0 ? games.length : index;
      games[slot] = next;
      catalog[slot] = metadata(next);
      return catalog[slot];
    },
    removeProject(id) {
      const i = games.findIndex(g => g.id===id);
      if (i<builtIn) return false;
      games.splice(i,1);
      catalog.splice(i,1);
      return true;
    },
    preview(id,aspect,time) {
      return games.find(entry=>entry.id===id)?.preview?.(time,view3D(aspect))??[];
    },
    start(id, count = 1, options) {
      game = games.find(entry => entry.id === id);
      if (!game) throw new Error(`Unknown game: ${id}`);
      announce=game.announcer?.();
      const settings=game.configure?.(options);
      remaining = settings?.duration ?? game.duration;
      view = view3D(16/9);
      const seed = count === 2 ? Math.floor(random() * 4294967296) : 0;
      boards = Array.from({length: count === 2 ? 2 : 1}, () => {
        const rng = count === 2 ? sequence(seed) : random;
        return {state: {...game.create(rng,settings), score: 0}, rng, previous: new Map(), previousPalms: new Map(),
          samples:[], lastSample:null};
      });
      return snapshot();
    },
    clearInput,
    tick(seconds, points, aspect, secondPoints = [], pointerPath = [], drive = {}) {
      if (view.aspect !== aspect) view = view3D(aspect);
      const dt = clamp(seconds, 0, .15);
      remaining = Math.max(0, remaining - dt);
      if (remaining > 0 && dt > 0) {
        const predicted = tracker.predict();
        boards.forEach(({state, rng, previous, previousPalms, samples}, index) => {
          const supplied = index === 0 ? points : secondPoints;
          const input = supplied.length && predicted[index]?.length ? predicted[index] : supplied;
          const hits = ({x, y}, radius) =>
            input.some(p => Math.hypot((p.x - x) * aspect, p.y - y) < radius);
          const pose = tracker.poses[index] ?? null;
          let swipes = [], palmSwipes = [];
          if (samples.length) {
            for (const {wrists,palms,interval} of samples) {
              swipes.push(...collectSwipes(previous, wrists, aspect, null, interval));
              palmSwipes.push(...collectSwipes(previousPalms, palms, aspect, null, interval));
            }
            samples.length = 0;
          } else if (!game.smoothSwipes || !pose) {
            const palms = pose ? pose.hands.map(hand => hand.palm).filter(Boolean) : [];
            swipes = collectSwipes(previous, input, aspect, index === 0 ? pointerPath : null);
            palmSwipes = collectSwipes(previousPalms, palms, aspect);
          }
          game.update(state, {dt, remaining, drive:index===0?drive:{}, pose, points: input, aspect, hits, swipes, palmSwipes, view, random: rng});
        });
        if(game.roaming && boards.every(b=>b.state.done)) remaining=0;
      }
      return snapshot();
    }
  };
}

var arcade = createArcade([
{...(() => {
function spawn(random) {
  return {x: .14 + random() * .72, y: .17 + random() * .66};
}

const radius = .085;
const dwell = .12;

return {
  title: 'Star Garden',
  description: 'Reach for glowing seeds. Grow your garden.',
  instructions: 'Hold a hand, finger or mouse over each glowing seed.',
  duration: 45, handTracking: 'none',
  background: ['#32634c', '#102b2a'],

  create(random) {
    return {target: spawn(random), hold: 0, latched: false};
  },

  update(state, {dt, hits, random}) {
    const hit = hits(state.target, radius);
    state.hold = hit && !state.latched ? state.hold + dt : 0;
    state.latched = state.latched && hit;
    if (state.hold < dwell) return;

    state.score += 10;
    state.hold = 0;
    state.latched = true;
    const old = state.target;
    for (let i = 0; i < 13; i++) {
      state.target = spawn(random);
      if (Math.hypot(state.target.x - old.x, state.target.y - old.y) >= .23) break;
    }
  },

  draw({target, hold}) {
    return [
      {type: 'circle', ...target, radius: radius * .67, color: '#ffdc7e', glow: radius},
      {type: 'ring', ...target, radius, progress: hold / dwell, color: '#fff2ba'},
      {type: 'ellipse', ...target, width: .031, height: .066, rotation: .55, color: '#685a32'}
    ];
  },

  finish({score}) {
    return `You collected ${score / 10} seeds. Play again to beat your score.`;
  }
};

})(), id: 'star-garden'},
{...(() => {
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
return {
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

})(), id: 'ion-drift'},
{...(() => {
const radius = .062;

function meteor(lane, y, random) {
  return {x: .14 + lane * .27 + random() * .18, y, speed: .24 + random() * .12};
}

return {
  title: 'Meteor Catch',
  description: 'Catch falling meteors before they slip away.',
  instructions: 'Touch a meteor as it falls to earn five points. They speed up over time!',
  duration: 30, handTracking: 'none',
  background: ['#383572', '#101430'],

  create(random) {
    return {meteors: [0, 1, 2].map(i => meteor(i, .5 - i * .24, random))};
  },

  update(state, {dt, hits, remaining, random}) {
    state.meteors.forEach((rock, i) => {
      rock.y += rock.speed * dt * (2 - remaining / this.duration);
      const caught = rock.y >= .08 && hits(rock, radius);
      if (caught) state.score += 5;
      if (caught || rock.y > 1 + radius) state.meteors[i] = meteor(i, -radius, random);
    });
  },

  draw({meteors}) {
    return meteors.flatMap(({x, y}) => [
      {type: 'ellipse', x, y: y - .09, width: .065, height: .23, color: '#ef6381'},
      {type: 'circle', x, y, radius, color: '#ff9958', glow: .04},
      {type: 'circle', x, y, radius: .039, color: '#fff0bb'}
    ]);
  }
};

})(), id: 'meteor-catch'},
{...(() => {
// Every third target is a shoulder shift. The other targets respond to depth or a pinch.
const bones = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],
  [23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]];
const fingers = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],
  [11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const circle = (p,radius,color,glow=0) => ({type:'circle',x:p.x,y:p.y,radius,color,glow});
const ring = (p,radius,color,progress=1) => ({type:'ring',x:p.x,y:p.y,radius,color,progress});
const mesh = faces => ({type:'mesh',x:0,y:0,faces});

function trace(shapes, joints, links, aspect, width, color) {
  const faces = [];
  for (const [i,j] of links) {
    const a = joints[i], b = joints[j];
    if (!a || !b) continue;
    const angle = Math.atan2(b.y-a.y,(b.x-a.x)*aspect);
    const dx = Math.sin(angle)*width/aspect, dy = -Math.cos(angle)*width;
    faces.push([color,a.x+dx,a.y+dy,b.x+dx,b.y+dy,b.x-dx,b.y-dy,a.x-dx,a.y-dy]);
  }
  shapes.push(mesh(faces));
}

function goal(score) {
  const i = score/10;
  const shift = i%3 === 2;
  const left = i%2 === 0;
  return {x:left ? .31 : .69, y:shift ? .45 : [.41,.56,.46,.35][i%4], shift, left};
}

return {
  title:'Pulse Reach',
  description:'Reach forward, pinch or lean to light up each portal.',
  instructions:'Aim at the blue ring and reach forward or pinch. Lean toward gold rings. With touch or mouse, hold over any ring.',
  duration:45,
  background:['#101437','#08304a'],
  decorations:false,
  bodyTracking:true, handTracking:'pinch',

  create() {
    return {time:0,hold:0,pose:null,burst:null};
  },

  update(state, {dt,pose,hits,aspect}) {
    state.pose = pose;
    state.time += dt;
    if (state.burst && (state.burst.life -= dt) <= 0) state.burst = null;
    const target = goal(state.score);
    const inside = p => p && Math.hypot((p.x-target.x)*aspect,p.y-target.y) < .13;
    let active;
    if (!pose) {
      active = hits(target,.13);
    } else if (target.shift) {
      const center = (pose.joints[11].x+pose.joints[12].x)/2;
      active = target.left ? center < .43 : center > .57;
    } else {
      const reach = [15,16].some(id => {
        const wrist = pose.joints[id];
        return inside(wrist) && (!pose.depth || (wrist.z != null && wrist.z < -.52));
      });
      active = reach || pose.hands.some(hand => hand.pinching &&
        (inside(hand.joints[8]) || inside(pose.joints[hand.id])));
    }
    state.hold = active ? state.hold+dt : 0;
    if (state.hold >= .14) {
      state.burst = {...target,life:.45};
      state.score += 10;
      state.hold = 0;
    }
  },

  draw({score,time,hold,pose,burst}, {aspect}) {
    const target = goal(score);
    const shapes = [];
    const lines = [];
    for (let i = -8; i <= 8; i++) {
      const x = .5 + i*.13;
      lines.push([0x185074,.5+i*.035,.68, x,1, x+.001,1]);
    }
    for (let i = 0; i < 6; i++) {
      const y = .68 + .32*((i+time*.6)%6/6)**2;
      lines.push([0x185074,0,y,1,y,1,y+.001,0,y+.001]);
    }
    shapes.push(mesh(lines));
    for (let i = 0; i < 22; i++) {
      shapes.push(circle({x:(i*.618)%1,y:.66-(i*.19+time*.027)%.64},.0025,'#498ba9'));
    }
    const color = target.shift ? '#ffcf61' : '#4beaff';
    shapes.push(circle(target,.129,'#122643',.03),ring(target,.13,color),
      ring(target,.104+.008*Math.sin(time*5),target.shift ? '#ab784e' : '#267098'));
    const facets = [];
    for (let i = 0; i < 8; i++) {
      const a = time*.7 + i*Math.PI/4;
      const point = (offset,r) => [target.x + Math.cos(a+offset)*r/aspect, target.y + Math.sin(a+offset)*r];
      facets.push([target.shift ? 0xffbc55 : 0x52ecff,...point(-.09,.16),...point(0,.14),...point(.09,.16)]);
    }
    shapes.push(mesh(facets));
    if (pose) {
      trace(shapes,pose.joints,bones,aspect,.006,0x438cb6);
      for (const i of [0,11,12,13,14,23,24,25,26,27,28]) {
        const joint = pose.joints[i];
        if (joint) shapes.push(circle(joint,i===0 ? .026 : .012,'#9eaefe'));
      }
      for (const hand of pose.hands) {
        trace(shapes,hand.joints,fingers,aspect,.003,hand.pinching ? 0xffdb70 : 0x91f7ef);
        for (const i of [4,8,12,16,20]) {
          const tip = hand.joints[i];
          if (tip) shapes.push(circle(tip,.007,hand.pinching ? '#ffdb70' : '#ffffff'));
        }
      }
      for (const id of [15,16]) {
        const wrist = pose.joints[id];
        if (wrist?.z == null) continue;
        const reach = Math.min(1,Math.max(0,-wrist.z/.52));
        shapes.push(ring(wrist,.047+.02*reach,reach===1 ? '#fffab3' : '#55eccc',reach));
      }
    }
    if (burst) {
      shapes.push(ring(burst,.13+(.45-burst.life)*.32,'#8effdf',burst.life/.45),
        {type:'label',x:burst.x,y:burst.y+burst.life*.23-.17,height:.06,text:'+10',color:'#ffffff'});
    }
    const cue = !pose ? 'Hold on the ring' : target.shift ? (target.left ? 'Lean left' : 'Lean right') :
      !pose.depth ? 'Hold on the ring' : pose.hands.length ? 'Reach or pinch' : 'Reach forward';
    shapes.push({type:'label',x:.5,y:.105,height:Math.min(.055,aspect*.08),text:cue,color});
    if (hold) shapes.push(ring(target,.116,'#ffffff',hold/.14));
    return shapes;
  }
};

})(), id: 'pulse-reach'},
{...(() => {
// A sunset orchard. Sweep through the harvest before it falls into the valley.

const {valley, splitFruit, slicePaths, drawEffects} = harvest3D;

const gravity = 1.95;
function launch(state, random) {
  const count = state.wave % 3 === 1 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const lane = i/(count-1);
    const from = .09 + lane*.82 + (random()-.5)*.09;
    state.objects.push({
      kind: (state.wave+i)%6, x: from, y: 1.17 + i*.08, z: .32 + random()*.22,
      vx: (.5-from)*.55 + (random()-.5)*.15, vy: -1.73 - random()*.2, vz: -.34,
      radius: .112, pitch: -.35, yaw: i, roll: lane-.5, spin: 1.3 + random()*1.7
    });
  }
  state.wave++;
  state.next += 1.87 - Math.min(.48, state.wave*.025);
}

function split(state, fruit, swipe, aspect) {
  splitFruit(state, fruit, swipe, aspect);
  const {x,y,z} = fruit;
  state.chain = state.comboTime > 0 ? state.chain+1 : 1;
  state.comboTime = .75;
  state.sliced++;
  const points = 10 + 5*(state.chain-1);
  state.score += points;
  state.popups.push({x,y,z,life:.72,text:state.chain > 1 ? state.chain+'×  +'+points : '+'+points});
}

return {
  title: 'Sky Harvest',
  description: 'Slice with both hands. Chain cuts for bonus points.',
  instructions: 'Sweep either hand or both through the fruit. Reach forward for a wider cut. You can also swipe with touch or mouse.',
  background: ['#6746ac', '#ff9775'],
  decorations: false,
  smoothSwipes: true, handTracking: 'palm',
  duration: 45,

  create(random) {
    const state = {time:0, wave:0, next:0, chain:0, comboTime:0, sliced:0,
      objects:[], drops:[], blades:[], trails:[], popups:[]};
    launch(state, random);
    return state;
  },

  update(state, frame) {
    const {dt, aspect, view, random} = frame;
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
    const cuts = slicePaths(state, frame);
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
      const hit = !obj.cut && target.y < 1 && target.y > 0 &&
        cuts.find(({swipe,extra}) => swipe.crosses(target, target.radius + extra));
      if (hit) split(state, obj, hit.swipe, aspect);
      else state.objects.push(obj);
    }
  },

  draw(state, view) {
    const shapes = valley(state.time, view.aspect);
    const ordered = [...state.objects].sort((a,b) => b.z-a.z);
    for (const obj of ordered) {
      const target = view.project(obj);
      shapes.push({type:'fruit', kind:obj.kind, cut:!!obj.cut,
        x:target.x, y:target.y, radius:target.radius, rotation:obj.roll});
    }
    drawEffects(state, view, shapes);
    return shapes;
  },

  finish({sliced, score}) {
    return `You scored ${score} points with ${sliced} ${sliced === 1 ? "cut" : "cuts"}. Try a longer chain!`;
  }
};

})(), id: 'sky-harvest'},
{...(() => {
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

return {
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

})(), id: 'tempo-circuit'}
]);
