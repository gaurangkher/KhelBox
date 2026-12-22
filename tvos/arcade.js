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
  function mesh({vertices, faces}, pose) {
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
      if (nx*a.X + ny*a.Y + nz*a.Z >= 0) continue;
      const norm = Math.hypot(nx, ny, nz);
      const light = Math.max(0, (-.46*nx - .71*ny - .53*nz)/norm);
      const gloss = Math.max(0, (-.26*nx - .42*ny - .87*nz)/norm) ** 28;
      const channel = (value, ambient) =>
        Math.min(255, Math.round(value*(.56 + .57*light) + ambient*(1-light) + 105*gloss));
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
    hands.push({id, joints:digits, pinch, pinching:pinch !== null && pinch < .38});
  }
  return {joints, hands, depth, shoulderWidth:depth ? width : null};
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

// The camera can reorder detections every frame. Keep each score tied to a
// calibrated side, including when only the player on the right is visible.
function createTracker() {
  let slots = [], poses = [];
  function observe(first, second, learning = false, handPoints = [], aspect) {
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
    const lanes = poses.map(pose => [15,16].filter(id => pose?.joints[id]).map(id => {
      const {x,y,z} = pose.joints[id];
      return {id, x:clamp(x,0,1), y:clamp(y,0,1), z};
    }));
    return {detected:bodies.length, lanes, visible:poses.map(Boolean), depth:poses.map(p => !!p?.depth),
      fingers:poses.map(p => p?.hands.length ?? 0)};
  }
  return {observe, get poses() { return poses }, clear() { slots = []; poses = []; }};
}

// Give both boards the same sequence without coupling their game state or scores.
function sequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createArcade(games, random = Math.random) {
  const catalog = games.map(({id, title, description, instructions, duration, background, decorations, bodyTracking}) =>
    ({id, title, description, instructions, duration, background, decorations, bodyTracking}));
  const tracker = createTracker();
  let game, boards, remaining, view;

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
        frame.message = `${result}  ${state.score} – ${score}`;
      }
    }
    return frame;
  }

  return {
    catalog,
    tracker,
    start(id, count = 1) {
      game = games.find(entry => entry.id === id);
      if (!game) throw new Error(`Unknown game: ${id}`);
      remaining = game.duration;
      view = view3D(16/9);
      const seed = count === 2 ? Math.floor(random() * 4294967296) : 0;
      boards = Array.from({length: count === 2 ? 2 : 1}, () => {
        const rng = count === 2 ? sequence(seed) : random;
        return {state: {...game.create(rng), score: 0}, rng, previous: new Map()};
      });
      return snapshot();
    },
    clearInput() {
      boards?.forEach(board => board.previous.clear());
    },
    tick(seconds, points, aspect, secondPoints = [], pointerPath = []) {
      if (view.aspect !== aspect) view = view3D(aspect);
      const dt = clamp(seconds, 0, .15);
      remaining = Math.max(0, remaining - dt);
      if (remaining > 0 && dt > 0) {
        boards.forEach(({state, rng, previous}, index) => {
          const input = index === 0 ? points : secondPoints;
          const hits = ({x, y}, radius) =>
            input.some(p => Math.hypot((p.x - x) * aspect, p.y - y) < radius);
          const swipes = [];
          function track(p, i) {
            const id = p.id ?? i;
            const last = previous.get(id);
            if (last && (last.x !== p.x || last.y !== p.y)) swipes.push(sweep(last, p, aspect));
            previous.set(id, p);
          }
          if (index === 0) pointerPath.forEach(track);
          input.forEach(track);
          for (const id of previous.keys()) {
            if (!input.some((p, i) => (p.id ?? i) === id)) previous.delete(id);
          }
          game.update(state, {dt, remaining, pose: tracker.poses[index] ?? null, points: input, aspect, hits, swipes, view, random: rng});
        });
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
  duration: 45,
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
const radius = .062;

function meteor(lane, y, random) {
  return {x: .14 + lane * .27 + random() * .18, y, speed: .24 + random() * .12};
}

return {
  title: 'Meteor Catch',
  description: 'Catch falling meteors before they slip away.',
  instructions: 'Touch a meteor as it falls to earn five points. They speed up over time!',
  duration: 30,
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
  bodyTracking:true,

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

return {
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

})(), id: 'sky-harvest'}
]);
