# KhelBox Android 0.3 — build and install

The Android edition now runs as an Android launcher app. It retains the existing native CameraX/MediaPipe motion hub and adds an embedded game screen using the same Star Garden UI as the browser and iPhone editions. No separate browser app is required.

## Get an APK using GitHub Actions (no Android Studio)

1. Extract this archive. Create a new private GitHub repository for KhelBox, and push the **contents of the KhelBox-Android directory**, including the hidden .github folder. Do not commit any credentials.
2. Open the repository's **Actions** tab. Select **Build KhelBox Android APK** → **Run workflow**. A push that includes Android or web files also triggers the build.
3. After a successful run, click the run and download the **KhelBox-Android-debug** artifact. Extract its ZIP to get `app-debug.apk`.
4. Transfer the APK to your OnePlus 6 and open it with Files. Android may ask to allow installation from that app; permit it only for this install, then revoke the permission. Alternatively, use `adb install -r app-debug.apk` from a computer with Android platform-tools and authorized USB debugging.

The workflow installs SDK 35, uses Java 17 and Gradle 8.9, regenerates the shared game UI and downloads the pinned MediaPipe Lite model during the build. The build produces an ARM64-v8a debug-signed APK for Android 9 (API 28) and newer. GitHub Actions is configured but has not been executed by the authoring environment. If an old build was signed with a different debug key, installing an update may fail; uninstalling that old app first deletes its app data.

## Build on a Mac with Android Studio

1. Install Android Studio with embedded JDK 17 (or choose an installed JDK 17 in Gradle settings), and SDK Platform 35 and Build Tools 35.0.0.
2. Open the extracted **android/** folder as a project.
3. Allow Gradle sync and the one-time dependency/model download. If Studio asks to use a Gradle wrapper, use Gradle 8.9 or install/select that version locally; a wrapper binary is not included.
4. Choose **Build → Generate App Bundles or APKs → Generate APKs** (menu wording varies). Or run the following from android/ with Gradle 8.9 and SDK configured:
   ```sh
   gradle :app:assembleDebug
   ```
5. Find the file at `android/app/build/outputs/apk/debug/app-debug.apk`. Android Studio can also install directly on your connected OnePlus 6 by selecting the device and pressing Run.

Do not publish a debug APK as a production Play Store release. A production release needs release signing and device testing.

## Play

- **Play with touch (no camera)** — open Star Garden, select Touch / mouse, and touch/hold the glowing seeds. Works without Wi-Fi or camera permission once the app is installed.
- **Start motion hub → Play motion game on phone** — grant camera permission, position the phone so the camera sees your upper body, hold both arms sideways and select Calibrate arms. Press Play. Native Android pose inference feeds the embedded game receiver over loopback; Wi-Fi is not required for this local mode. Use the native Back to KhelBox button to return to the camera preview.
- **TV play** — start the motion hub, then open the session URL on a TV-connected browser or the existing native Apple TV app. Same Wi-Fi and trusted LAN required. Use the camera preview and front/back camera toggle if needed.

The phone must remain in foreground. Stopping the hub or leaving the app stops the camera and invalidates the address. App requires an up-to-date Android System WebView/Chrome for modern embedded JavaScript features.

Privacy: CameraX and MediaPipe process images on-device. The bundled games need no online model downloads once installed. The hub transmits only normalized pose coordinates, confidence and performance metadata using a random-key session address. Local HTTP is not encrypted; never expose or port-forward the hub to the internet. Play in a clear space.

## Validation status

- Shared JavaScript engine + scripted web/native bridge and Android touch tests passed.
- Android manifest XML validated.
- No actual Android SDK or network access available in the authoring environment; native Kotlin has not been compiled, and APK assembly and on-device motion/TV behavior remain to be verified. The ZIP is source + CI configuration, not an APK.
- Before sharing, verify actual APK build, launch, camera permission, Android WebView version, touch mode, tracking, calibration, landscape preview, switch camera, and LAN receiver connection on the OnePlus 6.
