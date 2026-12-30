# Verification

## Tempo Circuit

- All 79 Node tests passed, including nine workout tests covering animated exercise geometry, encouragement and form warnings. Simulated poses cover all four exercises, unequal arm heights, repeated knee lifts, knee alignment, loss of tracking, recovery, guided play and team scoring.
- Voice tests covered solo milestones, exercise transitions, two simultaneous form errors, transient tracking errors and cooldowns between repeated cues. The packaged Mac app reported active speech and passed voice toggle checks. The browser showed the revised knee drive, squat and overhead reach demonstrations. Audio capture was unavailable for a mix review. The iOS source passed Swift parsing. Android native speech was not compiled locally.
- The packaged Mac app verified soundtrack start, mute, resume and stop. The browser and packaged Mac app ran a one-round guided arms workout through course selection, launch, pause and resume. Apple TV sources passed type checking and the JavaScriptCore bridge counted a simulated overhead reach for only the active player on a two-player board.
- Rebuilt iOS and Android game resources. Live exercise detection, feedback accuracy with two people in the room, and physical mobile and TV playback remain unverified.

## Ion Drift

- All 70 Node tests passed. The flight tests cover takeoff, altitude hold, flying over rocks, missing a relay at excessive height, landing and taking off again, steering, braking, boost recovery, impacts, the eclipse deadline, independent motion controls and successful rescues at three throttle settings.
- Browser checks covered the launch and flight displays in portrait and landscape, crossing the first relay, pausing and ending a flight. The packaged macOS app passed launch, boost, scoring, climb, landing, pause, resume and exit checks. A browser flight reached 52 metres, landed and took off again.
- Apple TV sources passed Swift type checking. The JavaScriptCore bridge scored 250 points at the first relay using simulated raised hands. The Android and iOS game assets were rebuilt. Live camera flight, touch hardware, Windows and physical TV playback still need device verification.

## Custom models and free-roaming worlds

- The shared build and all 60 Node tests passed. Coverage includes OBJ polygons and relative indices, GLB geometry, transforms and colors, malformed or oversized files, game code transfers, walking, turning, sidestepping, obstacles, pickups, hazards and completing a world.
- In the browser, walking forward in Crystal Valley collected a crystal for 10 points. The packaged macOS app imported Beacon.obj and completed a world with the keyboard. A fresh app profile imported its game code, added it to the arcade, reloaded and completed it using the on-screen controls.
- The Apple TV sources passed Swift type checking. The JavaScriptCore bridge loaded Beacon Trail and scored a pickup from simulated body and hand data. Windows, Android and iPhone file pickers, physical TV controls and live camera navigation still need device verification.

## Studio 3D

- The shared build and all 54 Node tests passed. New tests cover KB2 imports, projected depth, gravity, animated solids and cut halves, fast simultaneous palm swipes, two-player scores, reach, pinch, hazards and repeated lean and squat actions. The camera inputs in these tests are simulated.
- Browser playtesting produced a 25-point two-fruit combo. A top-down drag changed a melon's depth from 4 to 7 and undo restored 4. The 3D draft survived a reload.
- The packaged macOS arm64 app created a blank 3D draft, added a melon, changed its depth, started a simulated camera, returned to the draft, imported a shared copy and scored a slice. The tvOS sources passed a type check and the JavaScriptCore bridge imported a 3D game and rendered two halves after a swipe.
- Live camera play, Windows and physical phone and TV testing remain open.

## KhelBox Studio

- The shared build passed all 48 Node tests. Studio coverage includes game codes, invalid imports, gestures, hazards, two-player scoring, library changes and bundling a `.kbox` game into every platform package.
- In the browser, dragging an object, undoing the change, scoring during a playtest and adding Star Rush to the arcade worked. The arcade entry survived a reload.
- The packaged macOS arm64 app passed a test that created a game from scratch, changed its score value, scored in both the editor and arcade, started and stopped a simulated camera, imported the shared code and checked persistence after reload.
- The Apple TV JavaScriptCore bridge passed import, two-player scoring and removal checks. The iPhone and Apple TV sources passed Swift type checks. Full native builds are pending Xcode license acceptance and an Android SDK. Windows execution, physical phone and TV controls, and live camera play remain unverified.

## Sky Harvest motion controls

- All 43 Node tests passed, including independent jitter filtering, simultaneous palm reversals between draws, camera stalls, one-hand loss, worker scheduling and restoring multiplayer capacity. The JavaScriptCore test also scored a simultaneous two-fruit combo from three samples in one TV draw.
- A local headless Chrome check used the two bundled models and a 20 fps simulated stream of a still image. During a 3.2-second solo Sky Harvest sample, background inference produced about 60 animation frames and 19 tracking updates per second. With the worker disabled, the same sample produced about 43 animation frames and 15 tracking updates per second. This measures local scheduling and throughput. It cannot establish real camera latency, accuracy on moving hands or performance on other devices.
- The iPhone and Apple TV sources passed Swift type checks. Physical device testing remains open.

## 3D motion input

- `npm run build` and `npm test` passed locally with 34 tests. Coverage includes wrist and finger depth alignment, changing player order, ambiguous hand matches, tracking loss, reach, pinch, shoulder lean and 2D fallback.
- In Chrome, both bundled models processed a [MediaPipe test image](https://storage.googleapis.com/mediapipe-assets/male_full_height_hands.jpg) through a simulated video stream. The engine matched two 21-point hands to distinct wrists on a 33-point body. Pulse Reach displayed the resulting skeleton and scored three targets with the mouse in a separate round.
- The macOS arm64 desktop build passed the simulated camera and gameplay smoke test. Both the Mac and Windows x64 packages contained the expected game and both model files. Windows execution remains untested locally.
- iOS device and simulator sources and tvOS simulator sources passed Swift type checking. The JavaScriptCore smoke test ran all four games, including a synthetic 3D frame. The Android detector and frame code compiled in isolation against MediaPipe with Android stubs. The Gradle model task passed with cached files.
- This machine lacks the Android SDK and requires Xcode license acceptance for full Apple builds. Live camera accuracy, two-person performance, latency, thermal behavior and phone-to-TV pairing still need device testing.

## Earlier multi-platform builds

[GitHub Actions run 50592352808](https://github.com/gaurangkher/KhelBox/actions/runs/50592352808) passed all four jobs at `cb8d62e`. All four downloaded ZIPs passed integrity checks and matched their GitHub SHA-256 digests.

- Web passed 12 Node tests. The ZIP contains the generated HTML, manifest, icon and service worker.
- Android assembled the debug APK and verified its signature. The APK contains the ARM64 libraries, pose model and both generated arcade pages.
- iOS and tvOS compiled for their respective simulators. Both archives preserve the executable permissions. The iOS app bundles the same HTML as the web build.

App launch, camera tracking, physical devices and TV pairing remain untested.

## 0.1
- PASS: Node engine tests (5/5): calibration validity, rejection of tucked arms, occluded hand handling, hit dwell/debounce/score and round expiry.
- PASS: JS syntax check and Python syntax check.
- PASS: localhost demo serves HTML, CSS, JS, and pose endpoint; protocol version verified.
- NOT RUN: browser UI smoke test; installed Chromium launcher cannot find its executable.
- NOT RUN: Android Gradle build and camera testing; Android SDK/Gradle not installed in this environment.
- NOT RUN: Xcode/tvOS build, installation and physical phone/TV pairing.
- NOT MEASURED: OnePlus 6 real inference speed, thermals, latency, multiplayer.

## 0.2 cross-platform additions

- Node engine and scripted UI tests: 10 tests passed (existing Android tests + shared web engine, web/iOS asset parity, responsive collision, touch demo/reset and native bridge with synthetic pose).
- JavaScript syntax checks: passed.
- Swift frontend parse (syntax only) and Info.plist lint: passed.
- Full native iOS build/device/signed IPA: not performed; the Mac has the command-line tools, not full Xcode or the iOS SDK.
- Live browser smoke, PWA installation, CDN model loading, actual camera inference and LAN/Apple TV connections: not verified. Sandbox prohibited binding a localhost socket; scripted UI tests use simulated DOM and landmarks, not a real browser.
- Device acceptance still needed: camera orientation/mirroring, camera permission retry, local network permission, stable tracking/latency, TV connection/reconnect and stop/background lifecycle.

## 0.3 Android app additions

12 Node tests passed, including Android packaged asset parity and offline touch-only behavior in a simulated DOM. Android manifest XML parses. The original local checks did not include a native Android build.
