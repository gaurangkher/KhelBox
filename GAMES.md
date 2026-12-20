# Make a KhelBox game

Use Node.js 22 or newer from the repository root. The game tools use Node's built-in modules. You can start with a mouse and a browser.

```sh
npm run create-game -- firefly-hop
npm run dev
```

Open [the local arcade](http://127.0.0.1:8080/), select **Firefly Hop** from the game title and choose **Touch / mouse**. Touch the light and it hops to the other side. The command creates one file, `games/firefly-hop.js`, and refuses to overwrite existing games.

Edit the file, save and refresh the browser. For a first change, try setting `radius` to `.12`, `duration` to `20` and `state.score += 1` to `state.score += 5`. The preview rebuilds in memory on every refresh. Stop it with Ctrl+C.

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

- `points` is an array of `{x, y}` positions. The top left is `(0, 0)` and the bottom right is `(1, 1)`. Handle an empty array and allow play with a single point.
- `hits(center, radius)` checks whether any point touches a circle, accounting for board shape. Use the same radius for drawing and collision.
- `dt` is elapsed time in seconds, capped at 0.15. Multiply movement speed by `dt`. `remaining` is the time left in seconds.
- `aspect` is board width divided by height. `random()` returns a number from 0 up to but excluding 1. Use it for randomness so both boards can receive the same sequence.

### Drawing

All shapes take a center `x, y`, a `color` in `#RRGGBB` and an optional `glow`. Sizes, radii and glow are fractions of board **height**. A radius of `.08` means 8% of the height, even in portrait mode.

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
