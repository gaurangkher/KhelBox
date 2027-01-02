# KhelBox Wellness

Wellness is a dedicated top-level product category, distinct from the competitive motion arcade. It uses the same local camera and native motion bridge without mixing practice with arcade scores.

## Navigation

- **Arcade** → the game catalog and motion controls.
- **Wellness** → activity library → **Yoga Coach**, **Surya Namaskar**, **Mobility & Stretch**, **Balance Practice**, **Breathing & Relax**, or **Tempo Circuit** → guided practice → summary.
- **Back to Wellness** returns to the library. Opening the library or session selection does not turn on the camera. Starting a camera-based practice explicitly starts tracking. Navigating away ends the active practice, stops camera/voice and clears transient pose data. On motion-hub receivers, leaving practice stops polling; the remote phone camera itself is controlled by its host.
- Camera-free follow-along is still supported.

Every activity card shows the live animated instructor demonstrating that activity (poster stills are the reduced-motion fallback). Yoga Coach offers five standing sessions over eight poses. Surya Namaskar is a modified 12-step flow for one, two or four rounds, with a follow-along pace choice. Mobility & Stretch guides reaches, chest openers, side bends, folds, calf raises and gentle marching as holds and counted repetitions. Balance Practice guides weight shifts, heel-to-toe stands, single-leg stands and tree pose with wobble-tolerant feedback and support cueing throughout. Breathing & Relax paces three breathing patterns (coherent, relaxing, box) for one, three or five minutes with a visual pacer synced to the instructor's breathing; pauses are optional and it needs no camera. Tempo Circuit opens the shared interval workout with course, round, voice, and camera controls.

The instructor rig (`web/assets/instructor/instructor.glb`) is a separate asset, not embedded in the generated HTML, so each bundle stays small. The page fetches it relative to itself (`assets/instructor/instructor.glb`): on web it is the file beside `index.html` (cached by the service worker for offline use); motion-hub receivers get it from the phone hub under the session-token prefix (exact allowlisted route, `model/gltf-binary`); the iPhone app bundles it as a resource and serves it to its local page through a `khelbox-asset://` scheme handler; Android copies it into generated assets at build time (`copyInstructorModel` in `android/app/build.gradle.kts`) for the hub and intercepts the same relative path for the offline touch page. If the model cannot load, poster stills are shown instead.

Movements without a rig pose (side bend, tree, single-leg stand, heel-to-toe, calf raises, marching, weight shifts) are demonstrated by procedural bone offsets in the instructor player (`scripts/instructor/player.js`), applied after pose blending. The player also owns all runtime realism: physical materials per named material, procedural room environment, warm lighting, breathing/sway/blink life, and staggered transitions. Rebuild its bundle with the pinned command in that file's header after editing.

## Local practice history

The Wellness landing page shows the last finished practice if at least one unit was completed without skipping. It records just the activity ID, session name, completed count, total count, unit (poses, steps, movements or minutes) and local timestamp in device/browser local storage, when supported. It never saves images, landmarks, or alignment measurements. A Clear button removes the saved entry. There are no competitive wellness scores. Abandoning a session or skipping all poses does not add an entry. Storage is best-effort (for example, browsers can disable local storage); there is no cross-device sync.

## Extending the category

`web/category-ui.js` contains `WELLNESS_ACTIVITIES`, a registry of available activity IDs, panel IDs, titles and lifecycle callbacks. To add an activity:

1. Create its independently testable engine and UI and add them to the generated bundle in `scripts/build.mjs`.
2. Add a hidden activity panel and an actionable catalog card in `web/wellness.html`.
3. Register the activity with its enter/leave hooks and heading. The enter hook prepares the activity without camera permission; the leave hook must stop its voice/camera/session and remove transient tracking data.
4. If the activity offers practice history, pass its unit to `wellnessRecordPractice` (poses, steps, movements, minutes).
5. Add category and activity lifecycle, tracking loss and camera-free tests. Update the app-shell service worker cache when shipping HTML changes.

All camera feedback is approximate 2D landmark heuristics with unvalidated thresholds: it estimates visible shapes only and cannot assess joint loading, pain, balance quality, fall risk, or safe range of motion. Language stays gentle and non-clinical, support and skipping are always offered, and there is no competitive scoring anywhere in Wellness.

## Verify

```sh
python3 web/build.py
npm test
python3 -m http.server 8081 --bind 127.0.0.1 --directory web
```

Open http://localhost:8081. Select Wellness, launch Yoga Coach, try a follow-along practice, return to the catalog, then switch back to Arcade. Check camera start/stop and history clearing on supported target devices. The generated HTML is shared by web and native iPhone.
