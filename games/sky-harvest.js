// A sunset orchard. Sweep through the harvest before it falls into the valley.
import {harvest3D} from '../web/harvest.js';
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

export default {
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
