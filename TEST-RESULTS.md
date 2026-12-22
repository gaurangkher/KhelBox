# Verification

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
