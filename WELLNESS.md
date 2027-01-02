# KhelBox Wellness

Wellness is a dedicated top-level product category, distinct from the competitive motion arcade. It uses the same local camera and native motion bridge without mixing practice with arcade scores.

## Navigation

- **Arcade** → the game catalog and motion controls.
- **Wellness** → activity library → **Yoga Coach**, **Surya Namaskar**, or **Tempo Circuit** → guided practice → summary.
- **Back to Wellness** returns to the library. Opening the library or session selection does not turn on the camera. Starting a camera-based practice explicitly starts tracking. Navigating away ends the active practice, stops camera/voice and clears transient pose data. On motion-hub receivers, leaving practice stops polling; the remote phone camera itself is controlled by its host.
- Camera-free follow-along is still supported.

Yoga Coach and Surya Namaskar show an animated instructor. Tempo Circuit opens the shared interval workout with course, round, voice, and camera controls.

## Local practice history

The Wellness landing page shows the last finished practice if at least one pose was completed without skipping. It records just the activity ID, session name, completed pose/step count, total pose/step count and local timestamp in device/browser local storage, when supported. It never saves images, landmarks, or alignment measurements. A Clear button removes the saved entry. There are no competitive wellness scores. Abandoning a session or skipping all poses does not add an entry. Storage is best-effort (for example, browsers can disable local storage); there is no cross-device sync.

## Extending the category

`web/category-ui.js` contains `WELLNESS_ACTIVITIES`, a registry of available activity IDs, panel IDs, titles and lifecycle callbacks. To add an activity:

1. Create its independently testable engine and UI and add them to the generated bundle in `scripts/build.mjs`.
2. Add a hidden activity panel and an actionable catalog card in `web/wellness.html`.
3. Register the activity with its enter/leave hooks and heading. The enter hook prepares the activity without camera permission; the leave hook must stop its voice/camera/session and remove transient tracking data.
4. If the activity offers practice history, extend the history schema and summary label to the appropriate activity unit. The record supports poses for Yoga Coach and steps for Surya Namaskar.
5. Add category and activity lifecycle, tracking loss and camera-free tests. Update the app-shell service worker cache when shipping HTML changes.

Possible future experiences: guided mobility, gentle stretching, balance practice, and breathing or relaxation sessions. These are not implemented.

## Verify

```sh
python3 web/build.py
npm test
python3 -m http.server 8081 --bind 127.0.0.1 --directory web
```

Open http://localhost:8081. Select Wellness, launch Yoga Coach, try a follow-along practice, return to the catalog, then switch back to Arcade. Check camera start/stop and history clearing on supported target devices. The generated HTML is shared by web and native iPhone.
