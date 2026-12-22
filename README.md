# KhelBox motion arcade

An original, local-first motion gaming prototype. The phone runs native AI tracking and hosts a small game receiver; the display never receives camera images. Collect seeds in Star Garden, catch falling meteors in Meteor Catch or swipe through spinning 3D fruit in Sky Harvest.

## Try 3D tracking in Pulse Reach

Run `npm run dev` and open [Pulse Reach](http://127.0.0.1:8080/#pulse-reach). Choose **Start camera**, stand back with both arms stretched sideways, select **Calibrate arms**, then **Play**. Aim either wrist at a blue ring and reach toward the camera or pinch your thumb and index finger together. Lean toward each gold ring. Without a camera, choose **Touch / mouse** and hold over the rings.

The camera estimates body-relative depth. It cannot measure your absolute position in the room. Keep your whole body in view for leg movements and spread your hands apart for finger tracking. If finger tracking drops out, you can still reach with a wrist. The [game author guide](GAMES.md#3d-motion-input) shows how to use the same controls in your own games.

## Play Sky Harvest

Run `npm run dev` and open [Sky Harvest](http://127.0.0.1:8080/#sky-harvest) or select it from the game picker. Choose **Touch / mouse** and swipe across the fruit. For motion play, start the camera, calibrate and sweep either hand across a target. You have 45 seconds. The first cut earns 10 points. Keep cutting within 0.75 seconds of the last hit to earn 15, 20, then 25 points and up. Two players can compete side by side.

## Make a game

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

## Play solo or with a second player

Choose a game and start the camera or connect to a phone hub. Select **Calibrate arms** (**Calibrate** on Apple TV) and extend both arms horizontally with shoulders and wrists visible.

- **Solo** — Select **Play** as soon as one player is ready. Touch and mouse also play solo without a camera.
- **Two players** — Stand side by side with room to stretch. Each person can calibrate separately while both stay in view. Select **Play together** once both are ready. P1 plays on the left in mint and P2 on the right in orange. Each player gets the same sequence of targets, an independent score and a shared timer. The higher score wins.
- **Changing players** — Stay on your calibrated side. Scores follow positions, so swapping sides swaps controls. If one person steps out, the other can keep playing. The clock pauses when neither player is tracked. Reset or end the round and recalibrate to change between one and two players.

In Star Garden, hold either hand over a seed for 120 ms to earn ten points. In Meteor Catch, touch falling meteors to earn five points each.

## Performance and privacy
- Snapdragon 845: MediaPipe runs on CPU with limits of two bodies and four hands, 640×480 camera analysis target, latest-frame backpressure. Actual FPS/latency is unmeasured on this hardware.
- Receiver draws independently of tracking. HTTP polling uses a lightweight JSON message at up to ~20 Hz before request overhead. Only one current frame is retained. The hub can send 33 landmarks per body and 21 per hand, including image coordinates, estimated 3D positions, confidence, FPS and frame age. Version 1 keeps `points` and optional `secondPoints`. Older receivers can ignore the new fields. The phone never sends camera frames. No accounts, telemetry, microphone, or cloud inference. The session URL has a random token regenerated on each Start; HTTP is plaintext and not intended for public/untrusted networks. Do not port-forward the hub.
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
