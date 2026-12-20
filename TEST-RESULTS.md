# Verification — 0.1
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

12 Node tests passed, including Android packaged asset parity and offline touch-only behavior in a simulated DOM. Android manifest XML parses. No full Android SDK installed; dependency downloads blocked by session DNS restrictions. Native Android build, GitHub Actions execution, APK installation and device tests are pending.
