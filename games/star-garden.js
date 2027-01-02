function spawn(random) {
  return {x: .14 + random() * .72, y: .17 + random() * .66};
}

const radius = .085;
const dwell = .12;

export default {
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
