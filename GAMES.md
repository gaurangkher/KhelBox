# Make a KhelBox game

## KhelBox Studio

Open **Studio** from the arcade on the web, macOS, Windows, Android or iPhone. In a local preview, use [the Studio link](http://127.0.0.1:8080/#studio). Studio builds timed target games and first-person treasure hunts for one or two players.

### Build a free-roaming world

1. Select **New 3D → Crystal Valley** to edit the example or **Blank world** to start fresh. The map covers a flat, bounded area about 32 by 20 metres. Each world fits 32 objects.
2. Choose a model below the map and drag it into position. Under **Object**, change its size, lift, rotation and spin. Choose **Collectible** for an item that scores, **Solid** for an obstacle, or **Scenery** for a model players can walk through. Solid objects use a circular footprint around their base.
3. Leave at least one collectible with positive points. Set negative points to make a hazard. Under **Game**, choose the default action, theme, time limit and walking speed. Override the action on individual targets to mix walking, swiping, reaching and pinching.
4. Select **Set start** and tap the map. **Facing** rotates the starting arrow. Check that players can reach each treasure before sharing.
5. Choose **Playtest**. Use W and S to walk forward and backward, A and D to turn, and Q and E to step sideways. Arrow keys and the on-screen buttons also work. The minimap shows your direction and the remaining treasures. Walk into a pickup or get close and use its indicated action. A swipe works with a mouse or finger. Touch or hover to practice reach and pinch.
6. To try motion, select **Stop test → Test camera**, calibrate with arms out and press **Play**. Raise a hand above your shoulder to walk, lower it to stop, lean sideways to turn and squat to reverse. You can stay in place while moving through the world. Collect all positive items before time runs out.

### Import a custom model

In a world or a fixed-camera 3D game, select **Import model** below the stage. Choose a local file, check the preview and select **Add to scene**. Use **Z up** if a model appears sideways. The model joins the project's palette and can be reused. To remove a model from the palette, remove its instances first and reopen **Import model**.

- Use a static Wavefront OBJ or uncompressed GLB 2.0 with embedded triangle geometry. Studio normalizes size, retains GLB base colors and lets you choose a fallback color. It omits textures, external material files, rigs and animation. Custom targets in slicing games burst into particles. The built-in shapes have matching cut halves.
- Each file can contain up to 2 MiB, 1,536 vertices and 1,024 triangles. A project holds up to four imported models with a combined budget of 2,048 vertices and 2,048 triangles. Repeated copies can render up to 6,144 imported triangles in a scene.
- On Android, choose files from the offline touch game. Reopen **My games** in motion mode to test the same draft. On Apple TV, import the finished game using **Add game**.
- Try [Beacon.obj](examples/Beacon.obj) or open [Beacon Trail](examples/beacon-trail.kbox) with **Studio → Import**. The new KB3 game format includes the model geometry and colors. Keep the file or code to move the game to another device with this update. KB1 and KB2 games still open.

### Create a 3D motion game

Choose **New 3D**. **Orchard Slice** uses Sky Harvest's fruit, two-hand swipe tracking and split effects. **Crystal Rush** uses forward reaches. **Body Beats** mixes leaning with squats. **Blank 3D** starts with an empty scene.

1. Add up to ten melons, oranges, apples, crystals, cubes or orbs. Drag a model in the front view to set its position. For a tossed object this sets the top of its arc. The dots show its path.
2. Select **Depth view** to look down on the scene. Drag up to move away from the camera or down to come closer. You can also select a model and use the arrow keys. Select **Depth view** again to return to the front.
3. Under **Object**, set size, spin and movement. Try **Toss** for a gravity-driven arc, **Fly out** for motion toward and away from the player, or **Orbit** for a looping path. Set negative points to create a red-ringed hazard.
4. Under **Game**, set the world, speed, gravity, timer and combo bonus. Set **Player action** for the whole game. To combine gestures, select a model and change **Object → Action** from **Game default**. For example, add an orb to Orchard Slice and set it to **Squat**.
5. Choose **Playtest** to swipe with a mouse or finger. Touch or hover over targets to simulate the other actions. Choose **Stop test**, then **Test camera** to try real gestures on a camera or hub connection. Stretch both arms sideways, select **Calibrate arms**, then **Play**. **Back to Studio** returns to the draft without adding it to the arcade. In Android's touch-only mode, open motion mode for camera testing.
6. Choose **Add to arcade**. Share the resulting game with devices running the 3D Studio update. The new version reads both original KB1 codes and 3D KB2 codes.

Swipe with either or both hands. Reaching toward the camera widens a swipe. For **Reach**, extend a hand toward the camera while aiming at the target. For **Pinch**, keep your thumb and index finger visible to the hand tracker. **Lean** follows the center of your shoulders. **Squat** detects your shoulders lowering from their calibrated height. Return to center or stand up before repeating a body action.

These templates use a fixed gameplay camera. Camera depth is estimated relative to your shoulders. The split follows your swipe across the projected target. For custom game logic, use the JavaScript game tools below.

### Create a 2D game

1. Select **New game**. Start from Star Rush, Bubble Drift, Gem Dash or a blank game. Select the title to rename it.
2. Pick a star, gem, bubble, heart, coin or mine under **Add objects**. Drag it into place or select it and use the arrow keys. Turn on **Grid** to snap objects into place.
3. In **Object**, set its size, movement and points. Negative points make a hazard with a red ring. You can place up to 16 objects and need at least one that awards points.
4. In **Game**, choose a world, set the round time and choose Touch, Swipe, Reach or Pinch. Changing **Movement** here applies it to every object.
5. Choose **Playtest**. Swipe for a swipe game, or touch or hover over targets for the other actions. **Stop test** returns to editing.
6. Select **Add to arcade**. Start a camera or connect your motion hub to play with gestures. For two players, calibrate together.

### Save and share

**My games** lists local drafts and arcade games. Edits save as you go. Choose **Update arcade** to apply changes to a game you already added. Removing a game from My games deletes both copies on this device.

- **Share game** gives you a code for the current version. Save a copy before clearing app or browser storage. Games are local to each app or browser and do not sync automatically.
- On another device with Studio, select **Import**, paste the code, choose **Open in Studio** and then **Add to arcade**. The full browser and desktop editions can also download and import a `.kbox` file.
- On Apple TV, select **Add game** and enter the code using the remote or paste with the iPhone keyboard. Choose **Add to arcade**. Play with a phone motion hub. Make edits in Studio on a phone or computer and share a new code for the updated version.

Once the Studio update is installed, importing a game takes no rebuild. To include a game with every new installation, maintainers can place a downloaded file in `games/` with a unique name such as `games/moon-pop.kbox`, run `npm run build` and `npm test`, then package the apps. The file contains settings and object data only.

## Custom games with JavaScript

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
- `hand.palm` is the midpoint between the wrist and the average of the four finger knuckles. It provides `{id, x, y, z}` or is null if a landmark is missing. Depth uses the same shoulder-relative units as body joints.
- `frame.palmSwipes` holds separate palm paths with the same `crosses` method as `frame.swipes`. Each palm needs two consecutive samples to register movement. Use `swipe.to.id` to distinguish hands. [Sky Harvest](games/sky-harvest.js) checks both palm and wrist paths once per fruit and uses depth to widen a forward cut. Touch, mouse and older hubs supply only the regular `swipes` array of paths and leave `palmSwipes` empty.
- Set `smoothSwipes: true` on a game to use Sky Harvest’s adaptive filtering for wrist points and palm centers. Fast movements pass through immediately. The engine keeps up to eight camera samples per board between draws and discards history after a 300 ms gap. Camera swipes include `interval` in seconds. Use `swipe.interval ?? frame.dt` for speed checks. Touch and mouse retain their original paths.
- Set `handTracking` to declare what your game reads, so the camera pipeline can skip work: `'none'` never runs the hand model (pose wrists only), `'palm'` runs it every frame for palm centers and `palmSwipes`, and `'pinch'` runs it on alternate frames, reusing the last finger result between. Games that omit the field keep the original always-on finger tracking. During any camera round, detection capacity also locks to the calibrated players — one body and two hands solo — and full two-player search resumes between rounds. Wrist points are One Euro filtered and extrapolated to render time, and optical flow moves them between model inferences, so `points` update at camera rate even when inference runs slower; body joints and fingers still update at inference rate.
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
