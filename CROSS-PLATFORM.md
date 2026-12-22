# KhelBox 0.2 — iPhone + browser

This release expands the original OnePlus motion hub and Apple TV prototype without replacing either. Star Garden still uses a 45-second round, arm calibration, and 10 points per seed. All platforms share a [game catalog and engine](GAMES.md).

## 1. Standalone web app (fastest to try)

From the extracted KhelBox directory:

```sh
python3 -m http.server 8081 --bind 127.0.0.1 --directory web
```

Open http://localhost:8081/ in Chrome or Safari. Choose **Touch / mouse** to play without a camera, or **Start camera** to use body motion. Grant camera permission; stretch both arms sideways and select **Calibrate arms**, then **Play**. A small camera preview and inference diagnostics appear below the game.

The browser loads the pinned MediaPipe Tasks Vision 0.10.21 JavaScript/WASM runtime from jsDelivr and the pose and hand models from Google's model storage. No camera frames are uploaded by KhelBox; inference occurs locally. Internet access is required for first camera use and potentially later sessions. The offline app shell supports touch/mouse only; model files are not guaranteed cached.

For iPhone Safari or a second device, deploy the contents of web/ (not just index.html) to an HTTPS static host (Netlify, Cloudflare Pages, GitHub Pages, etc.). No backend or API key is required. On iPhone, open the HTTPS URL in Safari, tap Share → Add to Home Screen, then launch KhelBox. A remote HTTP URL such as a Mac's 192.168 address does not provide the secure context browser cameras need. An HTTP phone-hosted receiver is different: it receives landmarks only and does not ask for a camera.

The PWA app shell is cached after a successful online visit. If a new version is deployed, reload the page to pick up the network-first updated shell. Camera performance and browser compatibility must be tested on target hardware.

## 2. Native iPhone app (iOS 16+)

The iPhone app captures landscape-right frames with AVFoundation and runs both MediaPipe models on the phone. If the hand model fails, body tracking continues. If the pose model fails, Apple Vision supplies 2D body landmarks. The game runs in WKWebView and can also be played on a local-network receiver.

The first build needs internet access for [MediaPipeTasksVision](https://github.com/google-ai-edge/mediapipe/blob/v1.3.0/Package.swift) and the two model files. The app bundles these for offline play. Use an Apple silicon Mac for the iOS simulator.

Requirements: Mac with full Xcode and the iOS SDK, an iPhone running iOS 16 or newer, Apple signing team (personal team works for local device testing), and XcodeGen.

```sh
brew install xcodegen
npm run build
npm run prepare:ios
cd ios
xcodegen generate
open KhelBox.xcodeproj
```

In Xcode:
1. Select the KhelBox target → Signing & Capabilities. Select your Apple ID/team, adjust bundle identifier if needed, and enable automatic signing.
2. Connect your iPhone, trust the Mac, and enable Developer Mode if prompted.
3. Select the iPhone as run destination and click Run. The camera requires a real device; simulator can exercise touch mode.
4. Hold/stand the phone in landscape-right. Start camera and grant camera permission. Grant local network permission if you want TV play. The camera does not show a raw preview in the iOS build; use tracking status and calibration with both wrists visible.
5. For local motion play, calibrate and play on the iPhone. For a larger display, use the session address shown below the game or AirPlay screen mirroring.

## 3. iPhone or Android as TV motion hub

- Native iPhone: after Start camera, a random-key local HTTP session URL appears if the phone has a Wi-Fi IPv4 address and the listener is available. Open it in a browser on the same trusted Wi-Fi. The native Apple TV receiver can also use this address, following the original README.
- Android: start the motion hub and open the displayed session address to use the shared arcade in a browser.
- Web browser alone: standalone camera and game run on the same device. To play on TV from this mode, mirror the browser display or connect the computer via HDMI. The PWA is not a LAN HTTP pose server.
- Keep the camera phone in the foreground. Stop the camera when done; a new hub session has a new token. Tracking pauses on loss. Wi-Fi isolation, firewall restrictions, or VPNs may prevent receiver connections. No port forwarding.

### Motion data and privacy

The version 1 endpoint sends up to two 33-point bodies (`points` and optional `secondPoints`) and up to four 21-point hands (`handPoints`). Each landmark has image `x,y`, confidence, optional relative `z` and optional estimated world coordinates `wx,wy,wz`. The receiver uses `imageAspect` to match hands to wrists. Older 2D frames still work. Apple TV runs the shared game engine and uses the phone for camera tracking. See [3D motion input](GAMES.md#3d-motion-input) for the game API.

Camera images stay on the tracking device. Anyone with the session key and network access can read the coordinates and performance metadata. LAN traffic is not encrypted. No accounts, recording, analytics or upload service. Keep children in a clear play space and secure the device.

## Development

- `web/template.html`, `style.css`, `engine.js`, `geometry.js`, `spatial.js`, `app.js`: shared implementation.
- Run `npm run build` with Node 22+ to generate the web, phone and Apple TV resources. The older `python3 web/build.py` command calls the same Node builder.
- `npm test`: engine, platform parity and scripted game UI tests.
- `ios/`: native iPhone source and XcodeGen spec. Full Xcode required for build/signing.
- Android uses the generated arcade pages. Apple TV runs the same bundled JavaScript rules in JavaScriptCore and renders them with SwiftUI.
- `TEST-RESULTS.md`: verification scope and limitations.

The archive contains source, not signed IPA/APK binaries or a deployed website.
