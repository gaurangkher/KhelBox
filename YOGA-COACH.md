# KhelBox Yoga Coach

An original, noncompetitive, instructor-led standing yoga experience. It shares the existing web/iOS camera infrastructure and does not use third-party yoga videos, scripts or music.

See [WELLNESS.md](WELLNESS.md) for category navigation, lifecycle, and activity history.

## Run
From the project root:
```sh
python3 web/build.py
npm test
python3 -m http.server 8081 --bind 127.0.0.1 --directory web
```
Open http://localhost:8081, select Wellness → Yoga Coach, select a session, and choose Start with camera or Follow along without camera. Camera access requires HTTPS or localhost. The existing browser pose model must be downloaded; camera inference is local, no recordings or analytics are added.

The build packages the shared page for web, iPhone, and the Android receiver. The Android offline touch page offers camera-free practice.

## Sessions
- Daily reset: 4 poses (~2 minutes)
- Morning mobility: 7 poses (~3.5 minutes)
- Standing foundations: 7 poses (~3 minutes), Warrior II on both sides
- Wake-up flow: 7 poses (~3.5 minutes), reach/prayer/fold
- Evening wind-down: 5 longer holds (~3 minutes)
- Session cards are generated from `YOGA_SESSIONS` in `web/yoga-engine.js`; add a session there and it appears in the UI.
- Each step has a four-second instruction period, an illustrated pose reference, optional voice cues, and a timed hold. Full-body tracking must be available before the hold starts and while it counts down.
- Pause, resume, skip, end and switch back to Star Garden. Alignment is never required to progress. Follow-along mode does not generate a form score.

## Coaching
Eight pose targets: Mountain, Cactus arms, Five-point star, Warrior II screen left and screen right, Prayer, Overhead reach, and Standing forward fold (front-view; the fold gets its own framing check because the torso foreshortens). The engine checks confidence, framing, 2D torso alignment, arm placement, stance and approximate knee angles using the normalized 33-slot landmarks from the existing motion engine. The actual camera aspect ratio corrects for non-square pixels in normalized coordinate space; legacy frames fall back to 4:3. The guide is conceptual rather than a professional anatomical rendering. Warrior labels refer to the visible screen side so a mirrored user can follow them. Feedback is debounced and only one text correction is surfaced at a time. Speech uses device speech synthesis if available; users may turn it off.

2D estimates cannot establish foot rotation, weight distribution, joint loading, depth, pain, or safe range of motion. There is no personalized clinical instruction or injury assessment. Begin gently, use stable support as needed, and stop if pain or dizziness occurs. One person should stand in view; existing tracking selects one body and does not reliably distinguish multiple people.

## Verification
Run `npm test` for synthetic landmark, session progression, tracking loss, native bridge, and packaged UI coverage. Posture thresholds are unvalidated heuristics and should be reviewed by a qualified yoga instructor before a public release.

### On-device acceptance
1. Start a camera-free lesson; confirm reference drawing, timer, spoken cues (if supported), pause/resume, skip and completion.
2. Start live coaching in a well-lit space with full body visible. Verify the timer waits for framing, transitions when reliable, and freezes if ankles or wrists leave the frame.
3. Deliberately make a small comfortable change in arm placement during Mountain/Cactus, then return to the displayed reference. Check cue stability and behavior when you skip.
4. Test mirrored Warrior guidance on both sides without deep lunges or forced alignment.
5. Test camera denial, recovery, leaving the page, switching to Star Garden, and verify the camera stops.
6. Test Mac Chrome/Safari, iPhone Safari, native iPhone, and Android Chrome on the OnePlus 6. Confirm latency, audio permissions and frame fit.
