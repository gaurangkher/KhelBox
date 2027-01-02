# KhelBox motion arcade

An original, local-first motion gaming prototype. The phone runs native AI tracking and hosts a small game receiver; the display never receives camera images. Collect seeds in Star Garden, catch falling meteors in Meteor Catch or swipe through spinning 3D fruit in Sky Harvest.

## Motion navigation

Choose **Motion navigation** to enable the camera for menus. On a connected motion-hub receiver the cursor is available immediately. Point with your right wrist, or use your left when the right wrist is out of view. Hold over a control until the ring fills. Hold near the top or bottom edge of a scrollable panel to see more choices. Touch, mouse, and keyboard controls remain available.

On Apple TV, connect the phone hub, point left or right to move focus, then raise and hold your hand to select. On the Android hub screen, hold your wrist to the right and move it up or down to highlight a hub action.

## Practice yoga

Run `npm run dev`, open [KhelBox](http://127.0.0.1:8080/), and select **Wellness**. Choose Yoga Coach (five standing sessions), Surya Namaskar (one, two or four rounds, with a follow-along pace), Mobility & Stretch, Balance Practice, or Breathing & Relax (paced breathing, no camera). Every activity shows the animated instructor demonstrating it and supports camera coaching where relevant plus camera-free follow-along. Select Tempo Circuit in the same Wellness library for an interval workout. [Wellness guide](WELLNESS.md)

## Train with Tempo Circuit

Run `npm run dev` and open [Tempo Circuit](http://127.0.0.1:8080/#tempo-circuit). Select a course and one to eight rounds. The six-second countdown is for setup. Allow separate time to warm up and cool down.

| Course | Work / recovery | Exercises | Default rounds |
| --- | --- | --- | --- |
| Full-body HIIT | 30s / 15s | Knee drives, squats, overhead and side reaches | 3 |
| Low impact | 20s / 25s | Side reaches, alternating knee lifts, overhead reaches | 2 |
| Leg endurance | 35s / 25s | Squats and knee drives | 4 |
| Arms only | 25s / 20s | Overhead and side reaches | 3 |
| Gentle mobility | 20s / 25s | Side bends, calf raises, side steps, side reaches | 2 |
| Steady strength | 30s / 20s | Calf raises, squats, side steps, side bends | 3 |

Choose **Train with camera** and face the camera. Leave room to extend both arms without touching another person. Keep feet visible for leg exercises. For a shared workout, stand side by side, select **Calibrate arms** and both stretch your arms out until **Two players ready** appears. Select **Play together** and stay on your sides. Both players follow the same clock and get separate feedback. Five counted reps light up the five stars. The final score combines both players’ reps.

**Voice on** uses your device’s English speech engine for exercise announcements, recovery reminders and encouragement. In camera mode, the coach names the player who needs a correction. Player one stands on the left and player two on the right. A cue must persist for 350 ms before the coach speaks. If both players need help, the coach takes turns. Repeated corrections for the same issue are spaced at least nine seconds apart. Voice and music can be switched off separately.

The animated coach demonstrates knee drives and squats from the side and arm exercises from the front. Each player gets encouragement at rep milestones and interval transitions. Form corrections take priority. Use **Music on** to mute the original instrumental or adjust the volume with the slider. On Apple TV the music button cycles through volume levels.

**Follow along** runs the animated coach without camera access, scoring or form checks. Apple TV offers each course with its default round count through the phone motion hub.

The camera estimates visible joint alignment and range of motion from the front. It can miss movements, particularly with occlusion or poor lighting. It cannot determine whether an exercise is safe for you or measure training intensity. Use a comfortable range of motion. See the [NHS standing exercise guide](https://www.uhsussex.nhs.uk/resources/standing-exercises/) and [American Heart Association warm-up and cool-down guidance](https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/warm-up-cool-down).

## Fly Ion Drift

Run `npm run dev`, open [Ion Drift](http://127.0.0.1:8080/#ion-drift) and choose **Launch mission**. You have three minutes to rescue 312 survivors. Follow the blue marker through Glass Pass, Echo Station and The Scatter, then fly through the gold Ark Gate. Each relay repairs up to 15 hull points and recharges boost. Your final score rewards a quick escape with an intact craft.

- **Keyboard** — Hold W to take off and accelerate. Use ↑ and ↓ (or R and F) to climb and descend. Release to level out. Steer with A and D, brake or reverse with S, slide with Q and E, boost with Space and pause with Esc.
- **Touch or mouse** — Tap Thrust to take off. Hold the up or down button to change altitude. You can also hold the flight view and drag horizontally to steer and vertically to climb or descend.
- **Motion play** — Stretch out both arms to calibrate. Raise a hand just above shoulder level for thrust or both for boost. Reach overhead to climb, lean to steer and squat to descend and brake. Two pilots can calibrate side by side.

The first throttle input lifts the aircraft to 13 metres. The ALT display shows current altitude followed by the target gate height. Fly above rocks, then descend in time to enter the ring. To land, release thrust and hold ↓ until the display reads LANDED. The flight ceiling is 64 metres.

The 120 Hz arcade simulation models thrust, wing lift, vertical fans, drag, lateral slip and low gravity. Hard landings and impacts damage the hull. Apple TV uses the same simulation with simplified scenery and instruments.

## Create a game without coding

Select **Studio** in the arcade on web, desktop or phone. For a local browser preview, run `npm run dev` and open [KhelBox Studio](http://127.0.0.1:8080/#studio).

To make a first-person treasure hunt, choose **New 3D → Crystal Valley** or **Blank world**. Place collectibles and obstacles on the map, set a start position and choose **Playtest**. Use the arrows to explore. With **Test camera**, raise a hand to walk, lean to turn and squat to back up.

Choose **Import model** below the stage to add a static OBJ or GLB to a world or a fixed-camera 3D game. Try the [sample lantern](examples/Beacon.obj) or use **Studio → Import** to open [Beacon Trail](examples/beacon-trail.kbox), a complete world with the model included. See the [world guide](GAMES.md#build-a-free-roaming-world) for controls and file limits.

For a 3D game, select **New 3D** and choose **Orchard Slice**. Drag a fruit to set the top of its toss. Select **Depth view** to move it closer or farther away. Choose **Playtest** to slice with your mouse or finger, or **Test camera** to try both hands. Try **Body Beats** to play by leaning and squatting. See the [3D Studio guide](GAMES.md#create-a-3d-motion-game) for actions, physics and camera setup.

For a 2D game, start with **Star Rush**, drag a target, change its points and choose **Playtest**. For either format, select **Add to arcade** when ready. Your draft and arcade copy are saved on this device. Choose **Share game** to copy a game code, then use **Import** in Studio or **Add game** on Apple TV.

## Try 3D tracking in Pulse Reach

Run `npm run dev` and open [Pulse Reach](http://127.0.0.1:8080/#pulse-reach). Choose **Start camera**, stand back with both arms stretched sideways, select **Calibrate arms**, then **Play**. Aim either wrist at a blue ring and reach toward the camera or pinch your thumb and index finger together. Lean toward each gold ring. Without a camera, choose **Touch / mouse** and hold over the rings.

The camera estimates body-relative depth. It cannot measure your absolute position in the room. Keep your whole body in view for leg movements and spread your hands apart for finger tracking. If finger tracking drops out, you can still reach with a wrist. The [game author guide](GAMES.md#3d-motion-input) shows how to use the same controls in your own games.

## Play Sky Harvest

Run `npm run dev` and open [Sky Harvest](http://127.0.0.1:8080/#sky-harvest). Select **Start camera**, stretch both arms sideways, then choose **Calibrate arms** and **Play**. Sweep both hands through flying watermelon, oranges, strawberries, apples, lemons and peaches. Mint and gold trails show the path of each hand. Reach toward the camera as you sweep to widen a cut. Wrist tracking keeps working when the camera loses sight of your fingers. You can also choose **Touch / mouse** to swipe without a camera.

Quick back-and-forth sweeps count even when you return to your starting position between screen updates. The game steadies small movements separately for each palm and wrist. On supported browsers and desktop builds, a background worker runs the camera models. Solo rounds focus on one body and two hands. Reset the round and recalibrate to add a second player.

You have 45 seconds. The first cut earns 10 points. Slice two different fruit at once for a 25-point combo. Both hands hitting the same fruit counts as one cut. Keep cutting within 0.75 seconds of the last hit to earn 15, 20, then 25 points and up. Two players can compete side by side.

## Make a game with JavaScript

Write one JavaScript file for web, macOS, Windows, Android, iPhone and Apple TV. KhelBox handles input, calibration, timing, drawing and game selection. From the project root with Node 22 or newer, run

```sh
npm run create-game -- firefly-hop
npm run dev
```

For a spinning 3D gem with swipe controls, use `npm run create-game -- prism-pop --3d`.

Open [the local preview](http://127.0.0.1:8080/), choose **Firefly Hop** and select **Touch / mouse**. Edit `games/firefly-hop.js` and refresh. Run `npm run build` and `npm test` to package and check your changes. See the [game author guide](GAMES.md) for examples and the full API.

## Download a build

Open [GitHub Actions](https://github.com/gaurangkher/KhelBox/actions), select **Build KhelBox artifacts**, and open the run for your branch. Under **Artifacts**, download the file for your platform and extract it if it's a ZIP.

| Artifact | How to use it |
| --- | --- |
| `KhelBox-macOS.zip` | Extract `KhelBox.app` and open it on an Apple silicon or Intel Mac. |
| `KhelBox-Windows-x64.exe` | Run the portable app on 64-bit Windows (x64). No installation needed. |
| `KhelBox-Web` | Serve the extracted directory with `python3 -m http.server 8081 --bind 127.0.0.1` and open http://localhost:8081/ or deploy all four files to an HTTPS host. |
| `KhelBox-Android-debug` | Install `app-debug.apk` on an ARM64 Android 9+ device. See the [Android guide](ANDROID-APK.md). |
| `KhelBox-iOS-simulator.zip` | Drag `KhelBox.app` onto a running iPhone simulator on an Apple silicon Mac in Xcode's Simulator app. Use touch mode to play. |
| `KhelBox-tvOS-simulator.zip` | Drag `KhelBoxTV.app` onto a running Apple TV simulator and enter the phone's session URL. |

The iOS and tvOS builds are for simulators only. To run on physical devices, use the [iPhone setup](CROSS-PLATFORM.md) or [Apple TV setup](#tv) with your signing team.

The [workflow](.github/workflows/build.yml) runs on pushes to any branch that change games, build scripts, platform files, tests, `package.json`, or the workflow itself. Once the workflow is on the default branch, you can also choose **Run workflow** and select a branch.

## Desktop play and builds

Choose **Touch / mouse** and hover over a glowing seed to score. For motion play, choose **Start camera**, allow camera access, extend both arms and select **Calibrate arms**, then **Play**. The desktop apps bundle the game, MediaPipe runtime and both pose and hand models. Both modes work offline and camera frames stay on the computer.

These are development builds. The Mac app is ad hoc signed and has no Apple notarization. The Windows EXE is unsigned. Your operating system may warn when opening a downloaded copy.

To build from the repo root, use Node 24 and an internet connection for dependencies and the initial model download. Run `npm ci --prefix desktop` once, then choose the command for your platform.

| Platform | Build command | Local output |
| --- | --- | --- |
| macOS with Xcode Command Line Tools | `npm --prefix desktop run mac` | `build/desktop/KhelBox-macOS.zip` |
| Windows x64 | `npm --prefix desktop run win` | `build/desktop/KhelBox-Windows-x64.exe` |

The desktop jobs run `desktop/smoke.mjs` against each packaged app before upload. The test collects a seed with the mouse, checks 3D swipes, runs both models with a simulated camera and stops the camera.

## Quick preview (no phone required)
From the project root, run `python3 demo.py` and open http://127.0.0.1:8080/ on the same computer. Choose **Touch / mouse**, then hover over seeds. This verifies gameplay, not pose detection. Run `npm test` (Node 22+) for deterministic engine tests.

## Install the Android motion hub
1. On the OnePlus 6, confirm Android 9 or newer (Settings → About phone). Enable developer options and USB debugging, then connect to a Mac/PC using a data-capable cable.
2. Open the **android/** directory in Android Studio (Ladybug or later) with JDK 17 and Android SDK 35. Accept SDK licenses and allow Gradle sync. Dependencies and the MediaPipe pose and hand models download during the build. Both models run offline from the APK.
3. Select the connected OnePlus 6 and press Run. Alternatively, if Gradle 8.9 is installed locally, in android/ run `gradle :app:assembleDebug`, then `adb install -r app/build/outputs/apk/debug/app-debug.apk`. No Gradle wrapper or compiled APK is included.
4. Connect phone and display to the same trusted 5 GHz Wi-Fi. Place phone horizontally near the display with the camera facing you. Open KhelBox, grant camera permission, select **Start motion hub**. Switch front/rear camera if needed.
5. Check green skeleton, frame rate, and inference milliseconds; stand so both wrists and shoulders are visible. The front camera preview and tracked x-coordinate are mirrored. Preview overlay alignment is approximate on devices with differing preview/analysis aspect ratios.
6. Open the full session URL displayed on the phone in a computer browser. Do not turn off or background the phone while playing; the camera and session stop when app leaves foreground. The phone must be on Wi-Fi and network client isolation must be disabled.

## TV
- Easiest: Open the game URL in Chrome on a Mac/PC connected to the TV by HDMI. Alternatively use AirPlay screen mirroring from the Mac to Apple TV (may add latency). Many smart TVs support browsers; Apple TV itself has no general-purpose browser.
- Native Apple TV prototype: On Mac with recent Xcode and tvOS SDK, install XcodeGen (`brew install xcodegen`), then `cd tvos && xcodegen generate && open KhelBoxTV.xcodeproj`. Select your signing team and a unique bundle ID if needed. Pair the Apple TV with Xcode via Devices and Simulators and run on it. Enter the complete phone session address (including the session key) in the Apple TV app using the remote or Apple TV keyboard. Allow local network access when prompted. Select **Next game** between rounds. The receiver runs the shared game code locally and draws it with SwiftUI. Manual pairing in this milestone. Requires Apple signing/provisioning and compatible tvOS.
- Keep the phone app foregrounded and display on same local network. Stop hub when done.

## Navigate by motion

Once the camera or hub is tracking, your right wrist drives a cursor over the whole interface: hold it over any button for about a second to press it, and hold it over a dropdown (game, course, rounds) to open a dwell-friendly picker. Mid-round the dwell is longer so gameplay sweeps cannot trigger controls. Mouse, touch and the Apple TV remote keep working exactly as before; on Apple TV, point left or right to move focus and hold a hand raised to press.

## Play solo or with a second player

Choose a game and start the camera or connect to a phone hub. Select **Calibrate arms** (**Calibrate** on Apple TV) and extend both arms horizontally with shoulders and wrists visible.

- **Solo** — Select **Play** as soon as one player is ready. Touch and mouse also play solo without a camera.
- **Two players** — Stand side by side with room to stretch. Each person can calibrate separately while both stay in view. Select **Play together** once both are ready. P1 plays on the left in mint and P2 on the right in orange. Each player gets the same sequence of targets, an independent score and a shared timer. The higher score wins.
- **Changing players** — Stay on your calibrated side. Scores follow positions, so swapping sides swaps controls. If one person steps out, the other can keep playing. The clock pauses when neither player is tracked. Reset or end the round and recalibrate to change between one and two players.

In Star Garden, hold either hand over a seed for 120 ms to earn ten points. In Meteor Catch, touch falling meteors to earn five points each.

## Performance and privacy
- MediaPipe tries the GPU delegate first on web, Android and iOS, falls back to CPU if it fails, and before the first round times 24 frames: if the GPU median is over 28 ms it trials the CPU and keeps the faster delegate. The readout shows the delegate in use. Calibration searches for two players with pose only; a round locks capacity to the calibrated players (solo: one body, two hands) and runs the hand model only for games that read fingers or palms — pinch games at half rate. Web and Android request 512×384 at up to 60 fps (the models work on 224/256px crops); iPhone prefers a 640×480 60 fps format. Latest-frame backpressure everywhere. On top of that: the pose result publishes before the hand model finishes (fingers refine it), wrist lanes run through a One Euro filter and extrapolate to render time (50 ms cap), hub receivers get frames pushed over server-sent events with polling as fallback, and readouts split pose/hand milliseconds with true frame age. Between inferences, Lucas-Kanade optical flow tracks the wrist patches at camera rate (web worker; second analysis stream on Android, second capture output on iPhone, both optional if the device rejects them), seeded by each model result. Actual FPS/latency on the Snapdragon 845 target is still unmeasured on hardware.
- Receiver draws independently of tracking. The phone serves the latest landmark data as JSON. Receivers poll up to about 30 times per second and ignore duplicate frames. The hub can send 33 landmarks per body and 21 per hand, including image coordinates, estimated 3D positions, confidence, FPS and frame age. Version 1 keeps `points` and optional `secondPoints`. Older receivers can ignore the new fields. The phone never sends camera frames. No accounts, telemetry, microphone, or cloud inference. The session URL has a random token regenerated on each Start; HTTP is plaintext and not intended for public/untrusted networks. Do not port-forward the hub.
- The [build checks](TEST-RESULTS.md) cover compilation and packaging. Camera tracking and TV pairing still need device testing. Gradle fetches the third-party tracking models and dependencies at build time. See the [official MediaPipe sample](https://github.com/google-ai-edge/mediapipe-samples/tree/main/examples/pose_landmarker/android).
- Do not leave an aged phone charging unattended if it is swelling, overheating or damaged.

## Acceptance checklist on OnePlus
- Camera permission denied/retry; start/stop; switching cameras; pose loss and reacquisition.
- In a well-lit room record sustained FPS and inference time after 1 and 10 minutes. Initial target: ≥15 FPS and ≤100 ms processing (not a measured result).
- Compare browser pointer and physical hand directions. Check reach accuracy in all quadrants; compare tall/short players after recalibration. Verify replay and lost tracking pause.
- Disconnect Wi-Fi and stop hub: receiver should pause and show connection status. Restart yields new URL; reconnect manually.
- Verify Apple TV pairing, scoring, remote focus and reconnect on the actual hardware.

## Layout
- games/ — portable game definitions
- scripts/ — starter command, preview and package generator
- web/ — game engine, controller adapters and shared UI
- android/ — Kotlin/CameraX/MediaPipe, LAN HTTP server + web assets
- tvos/ — SwiftUI native receiver source and XcodeGen spec
- tests/ — game engine tests
- demo.py — mouse-mode local browser preview

## Next milestone
Measure camera/AI/display latency on device; refine camera geometry and reach bounds; add a GPU option if stable; test two-person tracking on older phones.

## Cross-platform release 0.2

See [CROSS-PLATFORM.md](CROSS-PLATFORM.md) for the new standalone HTTPS/PWA web app and native iPhone app (iOS 16+, MediaPipe tracking with Apple Vision fallback, optional TV hub). The Android and tvOS source above is preserved.

## Android app release 0.3

See [ANDROID-APK.md](ANDROID-APK.md) for building and installing an APK using Android Studio or the included GitHub Actions workflow. The app includes local touch and motion play in addition to the TV hub.
