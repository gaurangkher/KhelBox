const radius = .062;

function meteor(lane, y, random) {
  return {x: .14 + lane * .27 + random() * .18, y, speed: .24 + random() * .12};
}

export default {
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
