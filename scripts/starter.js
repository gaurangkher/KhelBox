const radius = .08;

export default {
  title: 'My Game',
  description: 'How many lights can you catch?',
  instructions: 'Touch the light to move it to the other side.',
  duration: 30,
  background: ['#124765', '#0b192d'],

  create() {
    return {light: {x: .25, y: .5}};
  },

  update(state, {hits, random}) {
    if (hits(state.light, radius)) {
      state.score += 1;
      state.light = {x: 1 - state.light.x, y: .2 + random() * .6};
    }
  },

  draw({light}) {
    return [{type: 'circle', ...light, radius, color: '#7fffd4', glow: .05}];
  }
};
