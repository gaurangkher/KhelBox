import {matchHands, playerPose} from './spatial.js';
import {view3D, sweep} from './geometry.js';

export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.confidence>=.55;
export function calibrate(points){
  const [a,b,l,r]=[11,12,15,16].map(i=>points[i]);
  if(![a,b,l,r].every(valid))return null;
  const span=Math.abs(l.x-r.x),shoulder=Math.abs(a.x-b.x);
  if(shoulder<.04||span<.25||span<1.65*shoulder||Math.abs(l.y-r.y)>.18)return null;
  const x=(l.x+r.x)/2,y=(a.y+b.y)/2;
  return {left:x-span*.57,right:x+span*.57,top:y-span*.48,bottom:y+span*.58};
}
export function hands(points,cal){
  if(!cal)return [];
  return [15, 16].filter(id => valid(points[id])).map(id => ({
    id,
    x: clamp((points[id].x - cal.left)/(cal.right - cal.left), 0, 1),
    y: clamp((points[id].y - cal.top)/(cal.bottom - cal.top), 0, 1)
  }));
}

// The camera can reorder detections every frame. Keep each score tied to a
// calibrated side, including when only the player on the right is visible.
export function createTracker() {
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

export function createArcade(games, random = Math.random) {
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
