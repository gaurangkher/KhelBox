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

export default {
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
