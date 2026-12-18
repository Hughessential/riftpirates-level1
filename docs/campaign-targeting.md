# Campaign targeting

The white brackets and lime diamond mark two depths on the same gun axis.
The campaign alternates its left and right barrels. At each depth, the
sight sits midway between their trajectories so firing won't shake the
instrument. The firing solution uses the actual next barrel.

The red bracket tracks the selected contact. A small amber ring shows the
predicted intercept when it clears the enemy and sight centers. Releasing
aim keeps passive prediction available. Only the existing aim input can
engage assistance. Ordinary assist confirms immediately. With Predator’s
Gaze installed, the arc follows its real mark timer. Guided lab bolts,
blocked paths and out-of-range shots retain both sights without a lead.

## Implementation

- [CampaignSight](../src/combat/CampaignSight.js) reads the current lock or
  uses the same read-only ranking as [TargetingSystem](../src/combat/TargetingSystem.js).
  The sight never advances an assist timer or writes a weapon target.
- In free flight the default depth interval is 19 to 31 m from the mounts.
  Steering opens it around 25 m. The camera's angle to the guns and the
  viewport aspect reduce the span at large offsets and in narrow windows.
  Both references project directly through the live camera every frame.
  Letting go closes the interval exponentially. A lock or lab cursor sets
  the near point to the actual gun convergence point.
- [PrimaryTrajectory](../src/combat/PrimaryTrajectory.js) defines the alternating
  muzzle, aim plane, lifetime and bounds used by the gun and pool. The lead
  solves in campaign coordinates. Player bolts inherit no extra ship velocity
  or scroll. A single reference represents the primary volley. Auxiliary
  and passive attacks retain their own logic.
- [Formation](../src/enemies/Formation.js) supplies the existing deterministic
  movement steps for intercept, dive, hold and strafe. Prediction advances a
  scratch position, assuming the current lane and action rate. Other targets
  use observed velocity. Unannounced maneuvers and random repositioning can
  change a future hit. The sight recomputes as the target moves.
- [Shared presentation](../src/targeting/) owns paths, motion filters, alignment,
  tracking, feedback and masking. The mask renders the visible hull into the
  scratch buffer before the scene pass. It removes pixels only from the sight
  surface, preserving the rest of the HUD.

## Playtesting

Run `npm run dev`, open [Testing Grounds](http://localhost:8000/?lab=1)
and select **Targeting**. Live edits switch the current preset to Custom.
Under **Reticle movement**, set the depth interval, separation, horizontal
and vertical steering influence, responsiveness and return sensitivity.
Enable the debug axis and world points to inspect the actual near and far
coordinates. The alignment threshold controls feedback in reference pixels.
Use **Prediction** to inspect the raw and smoothed lead, flight time and
reason for an unavailable solution. The reset button restores Approved
Green Reference. Leaving Testing Grounds clears the campaign overrides.
Crucible preferences remain independent.

With Vite running, use `npm run test:campaign-targeting` or
`npm run shots:campaign-targeting`. The latter writes full frames, a
side-by-side comparison and an offline gallery to `shots/campaign-targeting/`.
Set `CHROME_PATH` for a different Chromium executable, `RIFT_TEST_URL` for
a different server, and `ARENA_GPU=1` to use hardware rendering.

`npm run test:campaign-targeting:perf` runs a seeded 24-ship stress scene.
Set `RIFT_BASELINE_URL` to a second local build to alternate before and
after runs. The frame interval includes rendering. The targeting measurement
covers CPU work through draw submission.
