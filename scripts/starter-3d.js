// Faces list the color followed by vertex indices, wound outwards.
const gem = {
  vertices: [[0,-1,0], [1,0,0], [0,0,1], [-1,0,0], [0,0,-1], [0,1,0]],
  faces: [
    [0x64e9ff,0,1,2], [0x46c0ff,0,2,3], [0x64e9ff,0,3,4], [0x46c0ff,0,4,1],
    [0x4666ed,5,2,1], [0x845bed,5,3,2], [0x4666ed,5,4,3], [0x845bed,5,1,4]
  ]
};

export default {
  title: 'My Game',
  description: 'Catch a spinning gem.',
  instructions: 'Sweep through the gem to send it to the other side.',
  duration: 30,
  background: ['#232753', '#101028'],

  create() {
    return {pose: {x:.25, y:.5, z:0, radius:.13, pitch:.25, yaw:0}};
  },

  update(state, {dt, view, swipes, random}) {
    const {pose} = state;
    pose.yaw += dt * 2;
    pose.z = .3 * Math.sin(pose.yaw);
    const target = view.project(pose);
    if (swipes.some(s => s.crosses(target, target.radius))) {
      state.score += 1;
      pose.x = 1 - pose.x;
      pose.y = .25 + random()*.5;
    }
  },

  draw({pose}, view) {
    return [view.mesh(gem, pose)];
  }
};
