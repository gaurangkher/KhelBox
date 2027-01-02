import {projectGame} from './projects.js';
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

// One Euro filter: heavy smoothing at rest, almost none when moving fast,
// so jitter dies without the fixed lag of a plain low-pass. The filtered
// derivative doubles as the velocity used for render-time extrapolation.
export function oneEuro(point, last, dt) {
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
export function createTracker(onSample, onClear) {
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

export function createArcade(games, random = Math.random) {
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
