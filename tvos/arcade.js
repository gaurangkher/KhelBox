"use strict";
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
  return [15,16].map(i=>points[i]).filter(valid).map(p=>({x:clamp((p.x-cal.left)/(cal.right-cal.left),0,1),y:clamp((p.y-cal.top)/(cal.bottom-cal.top),0,1)}));
}

// The camera can reorder detections every frame. Keep each score tied to a
// calibrated side, including when only the player on the right is visible.
function createTracker() {
  let slots = [];
  function observe(first, second, learning = false) {
    const bodies = [first, second]
      .filter(p => Array.isArray(p) && p.length >= 33 && valid(p[11]) && valid(p[12]))
      .map(points => ({points, center: (points[11].x + points[12].x) / 2}))
      .sort((a, b) => a.center - b.center);

    // Do not let a second prediction of the same torso open another board.
    if (bodies.length === 2 && bodies[1].center - bodies[0].center < .16) bodies.pop();
    if (learning) {
      for (const body of bodies) {
        if (slots.length >= bodies.length) break;
        const bounds = calibrate(body.points);
        if (!bounds || slots.some(s => Math.abs(body.center - s.center) < .14)) continue;
        slots.push({center: body.center, bounds});
        slots.sort((a, b) => a.center - b.center);
      }
    }

    const lanes = slots.map(slot => {
      const nearest = bodies.slice().sort((a, b) =>
        Math.abs(a.center - slot.center) - Math.abs(b.center - slot.center))[0];
      if (!nearest) return [];
      const distance = Math.abs(nearest.center - slot.center);
      if (distance > .24 || slots.some(s => s !== slot && Math.abs(nearest.center - s.center) <= distance)) return [];
      return hands(nearest.points, slot.bounds);
    });
    return {detected: bodies.length, lanes};
  }
  return {observe, clear() { slots = []; }};
}

// Give both boards the same sequence without coupling their game state or scores.
function sequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createArcade(games, random = Math.random) {
  const catalog = games.map(({id, title, description, instructions, duration, background}) =>
    ({id, title, description, instructions, duration, background}));
  let game, boards, remaining;

  function snapshot() {
    const playing = remaining > 0;
    const [{state}, other] = boards;
    const frame = {
      playing, remaining, score: state.score,
      shapes: playing ? game.draw(state) : [],
      message: playing ? '' : game.finish?.(state) ?? `You scored ${state.score} points. Play again!`
    };
    if (other) {
      const score = other.state.score;
      frame.second = {score, shapes: playing ? game.draw(other.state) : []};
      if (!playing) {
        const result = state.score === score ? 'Tie!' : `Player ${state.score > score ? 1 : 2} wins!`;
        frame.message = `${result}  ${state.score} – ${score}`;
      }
    }
    return frame;
  }

  return {
    catalog,
    tracker: createTracker(),
    start(id, count = 1) {
      game = games.find(entry => entry.id === id);
      if (!game) throw new Error(`Unknown game: ${id}`);
      remaining = game.duration;
      const seed = count === 2 ? Math.floor(random() * 4294967296) : 0;
      boards = Array.from({length: count === 2 ? 2 : 1}, () => {
        const rng = count === 2 ? sequence(seed) : random;
        return {state: {...game.create(rng), score: 0}, rng};
      });
      return snapshot();
    },
    tick(seconds, points, aspect, secondPoints = []) {
      const dt = clamp(seconds, 0, .15);
      remaining = Math.max(0, remaining - dt);
      if (remaining > 0 && dt > 0) {
        boards.forEach(({state, rng}, index) => {
          const input = index === 0 ? points : secondPoints;
          const hits = ({x, y}, radius) =>
            input.some(p => Math.hypot((p.x - x) * aspect, p.y - y) < radius);
          game.update(state, {dt, remaining, points: input, aspect, hits, random: rng});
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

})(), id: 'meteor-catch'}
]);
