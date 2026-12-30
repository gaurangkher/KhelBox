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

// The camera can reorder detections every frame. Keep each score tied to a
// calibrated side, including when only the player on the right is visible.
export function createTracker(onSample, onClear) {
  let slots = [], poses = [];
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
    const lanes = poses.map(pose => [15,16].filter(id => pose?.joints[id]).map(id => {
      const {x,y,z} = pose.joints[id];
      return {id, x:clamp(x,0,1), y:clamp(y,0,1), z};
    }));
    if (learning) onClear?.();
    else onSample?.(lanes, poses, sampleMs);
    return {detected:bodies.length, lanes, visible:poses.map(Boolean), depth:poses.map(p => !!p?.depth),
      fingers:poses.map(p => p?.hands.length ?? 0)};
  }
  return {observe, get poses() { return poses }, clear() { slots = []; poses = []; onClear?.(); }};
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

// Filter once per camera sample, independently of display refresh. Small
// movements settle gradually. A fast swipe reaches the measured point immediately.
function stabilize(point, last, dt, aspect) {
  if (!last) return;
  const distance = Math.hypot((point.x-last.x)*aspect, point.y-last.y);
  const speed = Math.max(0,distance-.009)/dt;
  const response = clamp(Math.max(speed/1.1, (distance-.01)/.045), 0, 1);
  const gain = 1 - Math.exp(-dt/.11)*(1-response);
  point.x = last.x + (point.x-last.x)*gain;
  point.y = last.y + (point.y-last.y)*gain;
  if (point.z != null && last.z != null) {
    const depthGain = Math.max(gain, Math.min(1, Math.abs(point.z-last.z)*3));
    point.z = last.z + (point.z-last.z)*depthGain;
  }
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
  for (const p of wrists) stabilize(p, last?.wrists.find(q => q.id === p.id), interval, aspect);
  for (const p of palms) stabilize(p, last?.palms.find(q => q.id === p.id), interval, aspect);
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
  const metadata = ({id,title,description,instructions,duration,background,decorations,bodyTracking,smoothSwipes,roaming,hasModels,courses}) =>
    ({id,title,description,instructions,duration,background,decorations,bodyTracking,smoothSwipes,roaming,hasModels,courses});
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
        boards.forEach(({state, rng, previous, previousPalms, samples}, index) => {
          const input = index === 0 ? points : secondPoints;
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
