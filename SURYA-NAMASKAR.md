# Surya Namaskar — Wellness flow

Open KhelBox → Wellness → Surya Namaskar. This is a **modified** guided 12-step Sun Salutation, not a claim to reproduce every traditional style. It replaces Ashtanga Namaskara (eight-point lowering) with knees-down tabletop, uses a low-cobra option, avoids a forced backbend and allows manual progression, skipping and pausing.

## Session options
- One round: 12 steps. Two rounds: 23 steps. Four rounds: 45 steps. The closing prayer is shared with the next round's opening, and lead-leg cues alternate each round.
- Follow-along pace is a choice: Gentle (16 s/step), Steady (12 s/step, default), or Flowing (8 s/step). Camera-assisted mode is always self-paced.
- Camera-assisted timing is variable: there is no deadline to achieve the target. After an instruction interval, a stable approximate outline advances to the next expected pose.
- Voice instructions, visual reference, next-pose preview, breathing reminders, pause, manual continue and skip. No breath holding or alignment score.

## Sequence
| Step | Pose |
|---|---|
| 1 | Prayer (Pranamasana) |
| 2 | Raised arms (Hasta Uttanasana) |
| 3 | Forward fold (Hasta Padasana) |
| 4 | Low lunge (Ashwa Sanchalanasana) |
| 5 | Plank (Dandasana) |
| 6 | Knees-down tabletop (modified lowering) |
| 7 | Low cobra (Bhujangasana) |
| 8 | Downward-facing dog (Adho Mukha Svanasana) |
| 9 | Low lunge |
| 10 | Forward fold |
| 11 | Raised arms |
| 12 | Prayer |

## Transition-aware recognition
The new independent engine in `web/sun-engine.js` consumes the existing 33-slot landmark protocol, including monotonic frame sequence, frame age and capture aspect ratio. It evaluates a visible side-profile chain at confidence >=0.55, using normalized torso geometry, elbow/knee/hip angles, horizontal span and relative body segment height. Lunge recognition requires both legs. The reference drawings are illustrative; thresholds are not medically validated.

The state machine only accepts the **expected** pose, not arbitrary detected poses. It requires leaving the preceding detected shape, a minimum 3.5-second instruction interval, at least four independent recent matching frames spanning >=900 ms, and gaps <=350 ms. Stale/duplicate/reordered frames or missing geometry cannot add evidence. A camera failure returns to setup. Legacy native/hub aspect metadata falls back to 4:3; hub frame sequence must be available. If a motion hub restarts mid-session and frame sequence resets, restart the practice or continue manually. Pausing or tracking loss resets the evidence; manual continuation and skipping are tracked separately from automatic matches. Camera-free mode uses its timer only, never declares a camera match.

Local history stores only session ID/name, completed step count, total steps, and timestamp, not landmarks, camera images, or form estimates.

## Acceptance and limitations
- Set a stable landscape camera side-on to a mat with the whole body in view both standing and on the floor. Start with follow-along before trying camera mode.
- Verify both directions relative to the camera, neutral range of motion, supported or skipped shapes, occlusion, moving off-screen, delayed frames, pause, manual continuation, both rounds, audio toggle, and category exit cleanup.
- This system cannot measure floor contact, force, pain, joint loading, depth, balance, breath, or which anatomical leg leads. Front-view tracking is not supported for this flow; side-view anatomy and occlusion may produce false negatives/positives. Manual progression is intentionally always available.
- Run `npm test` for synthetic pose transitions, aspect and mirror handling, tracking loss, session controls, and native bridge coverage. Verify camera recognition and spoken cues on the target device.
