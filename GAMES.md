# Make a KhelBox game

Use Node.js 22 or newer from the repository root. The game tools use Node's built-in modules. You can start with a mouse and a browser.

```sh
npm run create-game -- firefly-hop
npm run dev
```

Open [the local arcade](http://127.0.0.1:8080/), select **Firefly Hop** from the game title and choose **Touch / mouse**. Touch the light and it hops to the other side. The command creates one file, `games/firefly-hop.js`, and refuses to overwrite existing games.

Edit the file, save and refresh the browser. For a first change, try setting `radius` to `.12`, `duration` to `20` and `state.score += 1` to `state.score += 5`. The preview rebuilds in memory on every refresh. Stop it with Ctrl+C.

## Build a 3D game

Run `npm run create-game -- prism-pop --3d`. With the preview server running, open [Prism Pop](http://127.0.0.1:8080/#prism-pop) and sweep through the spinning gem. The [3D starter](scripts/starter-3d.js) uses the same game API as the 2D starter. [Sky Harvest](games/sky-harvest.js) adds gravity, rotating fruit, cut surfaces, swipe trails and combo scoring.

- Store the model once as `{vertices, faces}`. Each vertex is an `[x, y, z]` triple in local coordinates. Each face starts with a numeric RGB color such as `0x64e9ff`, then at least three vertex indices. Order vertices so the cross product points outward. The renderer skips back faces.
- Place it with `{x, y, z, radius, pitch, yaw, roll}`. The center uses the usual board coordinates. Positive Z points away from the player, with the camera at Z = −1.6. Keep the whole model in front of that camera. Radius scales the model in board-height units. Angles are radians.
- In `draw(state, view)`, return `view.mesh(model, pose)` in the shapes array. It rotates, lights, projects and depth-sorts the faces. Draw separate objects from far to near. Use small, mostly convex meshes. This painter's algorithm can show overlaps for intersecting solids.
- In `update(state, {view, swipes})`, use `const target = view.project(pose)` and `swipes.some(s => s.crosses(target, target.radius))`. A swipe has `from`, `to`, `angle` and `length` in board heights. Swipes use the screen plane. KhelBox tracks wrist identities and clears swipe history when tracking pauses.
- Add a score popup with `{type:'label', x:.5, y:.3, text:'+10', height:.06, color:'#ffea99'}`. Set `decorations: false` to hide the default leaf pattern when drawing your own landscape.

The same JavaScript geometry code feeds Canvas on the web, desktop and phones, and SwiftUI on Apple TV. The renderer runs offline without a separate graphics package.

## 3D motion input

Each player's `update` receives its own `frame.pose`. [Pulse Reach](games/pulse-reach.js) demonstrates reaching, pinching, leaning and drawing the skeleton. Set `bodyTracking: true` on your game to keep tracking with visible shoulders when wrists go out of view. Initial calibration still requires both shoulders and wrists. The default works for games that need at least one visible wrist.

For example, add a depth check to the starter's light. This scores once on contact and keeps the light playable with pointer or 2D input.

```js
update(state, {pose, points, hits, aspect, random}) {
  const {light} = state;
  const touching = pose?.depth
    ? points.some(p => p.z != null && p.z < -.52 &&
        Math.hypot((p.x-light.x)*aspect, p.y-light.y) < radius)
    : hits(light, radius);
  if (touching) {
    state.score += 1;
    state.light = {x: 1-light.x, y: .2+random()*.6};
  }
},
```

- `pose` is null for mouse, touch or a missing player. `pose.joints` follows the [33 MediaPipe body indices](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker). Shoulders are 11/12, wrists 15/16, hips 23/24 and ankles 27/28. Missing joints and those below .55 confidence are null.
- Joint `x,y` are calibrated board coordinates and can extend beyond the board. `z` is depth relative to the shoulder midpoint in shoulder widths. Negative means toward the camera. Check `pose.depth` and each joint's `z` before use. Choose a threshold for your game. This scale is independent of the virtual scene's Z axis.
- `joint.image` holds camera coordinates including the model's own relative Z. `joint.world` holds estimated hip-relative meters, with X following the preview, Y down and Z away. Hand coordinates are aligned at the body wrist. `pose.shoulderWidth` is in meters. These are single-camera estimates. A 2D hub provides null for unavailable depth and world coordinates.
- `pose.hands` contains up to two matched hands. Each has a body wrist `id` (15 or 16) and `joints` in [MediaPipe's 21-point hand order](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker). Hand joint confidence of 1 indicates a reported landmark. It carries no per-finger probability. Ambiguous wrist matches are omitted, so use the ID instead of relying on array order.
- `hand.pinch` is thumb-to-index tip distance (4 to 8) divided by palm width (5 to 17), or null when unavailable. `hand.pinching` is true below .38. Use `pose?.hands.some(hand => hand.pinching)` for either hand. Provide a wrist control for players whose fingers are hard to see.

## How games fit together

Each file directly under `games/` with a `.js` extension defines one game. Its filename without the extension is its stable ID. Use lowercase words separated by hyphens, start with a letter and keep the ID when changing the title so players keep their saved best. Star Garden opens first. Other titles follow in filename order.

[The starter](scripts/starter.js) is a complete game. [Star Garden](games/star-garden.js) shows how to measure a hold and draw a progress ring. [Meteor Catch](games/meteor-catch.js) shows how to animate several objects at different speeds.

Use one `export default {` object per file. Local helper functions and constants can go above it. Keep mutable data in the state returned by `create` so a replay or another player gets an independent board.

| Field or function | What to provide |
| --- | --- |
| `title`, `description`, `instructions` | Short, plain text for the picker, subtitle and how to play. Keep instructions readable on a small screen. |
| `duration` | Round length in positive whole seconds. |
| `background` | Two `#RRGGBB` colors for the arena gradient. |
| `create(random)` | Return a fresh object with your game data. The engine adds `score: 0`. |
| `update(state, frame)` | Change state in place. Keep the score an integer. The host handles time limits and tracking pauses. |
| `draw(state)` | Return an array of shapes in back-to-front order. Leave state unchanged. |
| `finish(state)` | Optional. Return a short result message for solo play. |

### Input and timing

Each call to `update` gets a frame for one board. The same game works with touch, a mouse and calibrated wrists.

- `points` is an array of `{x, y}` positions. The top left is `(0, 0)` and the bottom right is `(1, 1)`. Wrist points also carry `id` and nullable `z`. Handle an empty array and allow play with a single point.
- `hits(center, radius)` checks whether any point touches a circle, accounting for board shape. Use the same radius for drawing and collision.
- `dt` is elapsed time in seconds, capped at 0.15. Multiply movement speed by `dt`. `remaining` is the time left in seconds.
- `aspect` is board width divided by height. `random()` returns a number from 0 up to but excluding 1. Use it for randomness so both boards can receive the same sequence.

### Drawing

Circles, rings and ellipses take a center `x, y`, a `color` in `#RRGGBB` and an optional `glow`. Sizes, radii and glow are fractions of board **height**. A radius of `.08` means 8% of the height, even in portrait mode.

```js
draw({light}) {
  return [
    {type: 'circle', ...light, radius: .08, color: '#ffd080', glow: .04},
    {type: 'ring', ...light, radius: .1, progress: .75, color: '#ffffff'},
    {type: 'ellipse', ...light, width: .03, height: .06, rotation: .5, color: '#724730'}
  ];
}
```

Ring progress runs from 0 to 1. Ellipse rotation is optional and measured in radians. Adding a new shape type requires updating the build validator, web renderer and SwiftUI renderer together.

## Test and ship

```sh
npm run build
npm test
```

The build discovers games, checks their metadata and sample frames, then generates the packages below. Try both wide and narrow screens, a replay, switching games, and tracking loss before shipping. Add game-specific tests alongside [the engine tests](tests/engine.test.mjs) for scoring and edge cases.

| Target | Generated game resources |
| --- | --- |
| Web, PWA, macOS, Windows | `web/index.html`. Desktop preparation embeds the offline camera runtime separately. |
| iPhone and its browser receiver | `ios/Resources/index.html` |
| Android and its browser receiver | `android/app/src/main/assets/arcade/index.html` and `touch.html` |
| Apple TV | `tvos/arcade.js` runs in JavaScriptCore. SwiftUI draws the scene. Select **Next game** between rounds. |

Commit the game file with the regenerated resources. The [build workflow](.github/workflows/build.yml) also regenerates these resources before packaging. Rebuild and install the app on each device to get new games. Apple TV uses its own installed catalog and receives pose data from the phone.

Games run as trusted application code. Review contributions before building them. Keep game files self-contained and synchronous. Imports, DOM access, timers, network requests, platform APIs and external assets are outside the portable game API.
