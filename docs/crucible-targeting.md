# The Crucible targeting guide

![Standard sight in the calibrated KESTREL duel](previews/crucible-targeting.png)

The center dot is the current weapon direction. The green diamond is where to aim. Follow the shrinking green dots until the two centers meet. A white dotted line joins a moving enemy to the predicted shot. The amber arc belongs to missile acquisition. **LOCKED** and a red check indicate guided launch eligibility.

## Try it in a few minutes

1. Run `npm run arena` from the checkout and open [The Crucible](http://127.0.0.1:8000/?lab=1&arena=crucible). Solo flight works without the room server.
2. Open **F2 → Targeting**. Use **Jump to section** to navigate. Detach the tab with its window control and drag its title or edges. F2 keeps flight live. Click in the game or press **M** to recapture the pointer.
3. Choose **Approved Green Reference** in the preset list, called **Standard** in F1. **Reference flight · 82%** replaces the current solo match with a paused stock Cruiser duel. It stages a real KESTREL crossing at 759 m. F3 resumes and restores your previous sight unless you edited it during the comparison. The drill changes the solo loadout and arena setup. Save any arena setup you want to reuse first.
4. Select **Drills → Moving** to launch a new Training match. Set target distance, speed, trajectory angle and class before launching. Try 759 m and 200 m/s with Ballistic and Missile equipped. **Freeze targets** stops their movement while your ship keeps flying.
5. Watch the white line lead the target. Steer toward the diamond, then fire as the diamond nests around the center dot. Switch to Railgun to compare an instantaneous shot. Use **F3** to pause and **F4** to advance one simulation tick.
6. Keep the hostile inside the forward cone until the arc closes. Use secondary fire to launch a missile. **Behind cover**, **Behind pilot** and **Incoming missile** exercise obstruction, edge cues and defensive warnings.
7. Select **Multi-lock group**. Start with four ships. Keep them in the cone until the count shows four locks, then right-click or press B once. Reduce **Simultaneous locks** under **Lock & tracking** to compare assignment priorities. Turn off **Multi-lock testing** or reset the overrides when done.
8. Try the corner inset and frame size under **Primary geometry**, then the diamond gap and stroke under **Diamond geometry**. Each field has a reset. The panel supports numeric entry and live dragging.
9. Open **Save & load**, type a name and select **Save**. Use **Duplicate**, **Rename**, **Delete**, **A / B**, **Copy**, **Export JSON** or paste JSON and choose **Import JSON**. The built-ins are read-only.
10. **Restore green** restores the approved presentation. **Preset manager → Reset all targeting controls** also restores the solo targeting rules and starting drill options. General arena values such as God Mode and the current match remain separate.

## Inputs and pilot preferences

| Action | Mouse and keyboard | Standard gamepad |
| --- | --- | --- |
| Aim | Mouse or arrows | Right stick |
| Select best available contact | Tap middle mouse | Tap X |
| Cycle eligible contacts | Tab | Y |
| Clear selection and suspend automatic selection | Hold middle mouse for 450 ms | Hold X for 450 ms |
| Resume selection | Select or cycle | X or Y |
| Primary and secondary fire | Left and right mouse | RT and B |
| Thrust, strafe and boost | W/S, A/D and Shift | Left stick and LT |
| Roll and dodge | Q/E and Z/X | LB/RB and D-pad left/right |
| Change bindings | F1 → Controls | Start, then Y → Controls |
| Tune in flight | F2 or backtick | Click left stick for workspace navigation |

Hold-to-release follows the remapped select control. Keep gamepad navigation off to fly with the sticks while editing with the pointer. Typing in fields suppresses flight shortcuts. See the [full flight controls](../CRUCIBLE.md#controls) for cameras and powers.

**F1 → Targeting** opens pilot preferences. F1 pauses solo flight. In a room it sends neutral controls while the match continues. Pick Standard, Minimal, Competitive, High Contrast or Custom. Sections cover general presentation, both sights, prediction, tracking, weapon feedback, sound and accessibility. Try the blue/orange or yellow/violet palette, thicker outlines, larger indicators, reduced motion or reduced flashing. You can reset a section or the category.

The browser saves a versioned targeting record in `riftpirates-crucible-settings-v1` alongside other arena preferences. Older prediction preferences migrate. Imports check names, data types, color syntax, numeric bounds, step sizes and related minima/maxima. Campaign saves, room state, temporary drills, developer rules, diagnostics, legacy comparison and forced profile previews stay out of targeting presets.

## F2 → Targeting

| Section | What to try |
| --- | --- |
| A · General presentation | Toggle the legacy sight for comparison. Adjust overall visibility, layers, scale, keylines, pixel snapping and glow. |
| B · Primary geometry | Change frame, bevels, insets, wings, center point, cross ticks and segmented lower gauge. |
| C · Diamond geometry | Set size, aspect, rotation, tips, line weight, center plus and contrast. |
| D · Colors | Edit individual sight, feedback, telemetry and warning colors with a picker or hex value. |
| E · Reticle motion | Compare response, inertia, bank, boost, convergence depth, separation limits, alignment and reduced motion. |
| F · Alignment dots | Tune automatic count or a fixed count, taper, padding, visibility and travel. |
| G · Predictive aiming | Compare Intercept with Direct, change smoothing, horizon or solve frequency and optionally estimate acceleration. Solo rules also change real projectile speed, lifetime or inheritance. |
| H · Lock & tracking | Adjust labels, vitals, optional speed and range, bracket sizing and arc. Solo options cover search priority, sticky selection, cone, range, grace, decay, break conditions, lock slots and assignment. |
| I · Weapon feedback | Preview one of six profiles. Tune recoil, dispersion, cooldown emphasis, confirmation geometry and aggregation. |
| J · Targeting audio | Audition selection, acquisition, lock, loss, alignment, hits, shield, critical, elimination, incoming and multi-lock cues. Adjust volume, pitch, progression and cooldown. |
| K · Test scenarios | Launch stationary, moving, lateral, approaching, retreating, orbiting, evasive, accelerating, rotating, covered, rear, group or missile drills. Change speed, pause, freeze, reset or clear. Solo overrides include invulnerability, weapon cooldowns and bot fire. |
| L · Visual previews | Show labeled three-second cosmetic states, including 25/50/82/100% acquisition, lock loss, impacts, an edge warning and special weapons. **End preview** clears early. |
| M · Diagnostics | Read contact, relative motion, current weapon, impact, error, alignment, eligibility, sensor, locks, frame costs, ping and tick data. Enable individual vector layers for boresight, LOS, aim envelope, collision bounds, trajectory, cone, raw and smoothed positions. |
| N · Preset manager | Manage named cosmetics, compare A/B, validate JSON, restore defaults. Cinematic and Precision are extra developer presets. |

## What the instruments measure

- **Near sight.** The ship's local −Z axis starts at its center. The renderer projects that ray through the current camera after the rig updates. It uses the solution's depth when available and clips against world geometry. Recoil and bank affect the frame. The aiming point stays on the ray. The reference drill and normal flight use the same projection code.
- **Far sight.** With no selection, a short forecast uses the ship's velocity, commanded turn rates, roll and boost. Level flight can produce coincident centers. With a contact, the solver finds the earliest positive interception within reachable range, lifetime and the configured horizon. The diamond marks the required launch direction. Speed inherited from the shooter changes the future impact point relative to that direction. Invalid, obscured or rear solutions cannot generate a firing confirmation.
- **Alignment.** The green dots compress and disappear at convergence. A short lime accent and gauge movement acknowledge alignment. Valid gun solutions also use angular error, hull and projectile radii, time of flight and dispersion. The tighter limit wins. A separate exit threshold and repeat delay suppress flicker. The aim cue changes no projectile, damage or accuracy.
- **Tracking.** The default search ranks hostile live contacts by boresight and range. A margin protects the current automatic choice. Manual selection is sticky. Cycling uses stable seat order. The HUD checks sensor range, ship LOS and camera cover before showing the contact. Edge chevrons preserve camera-space bearing behind the pilot. A separate missile cue follows the nearest assigned threat. Labels move away from the aim point, instruments and open workspace windows, and can yield to the top readout in crowded views.
- **Weapons.** Ballistic expands under sustained fire. Scatter reflects the pellet cone. Beam and Railgun use a direct ray and precision ticks. Plasma uses violet accents and its own speed. Missile uses acquisition and confirmed guidance, with approximate time to arrival because its path turns. Ultra adds violet details. Cooldown animation uses the equipped weapon's real interval. This arena has unlimited ammunition, with no heat or charge resource. Ship classes use a common collision radius.
- **Feedback.** Only confirmed damage produces hit markers. Shield, break, hull, critical, missile and elimination events use different geometry. Event IDs suppress repeats. Higher priority impacts replace weaker ones in the aggregation window. Short synthesized cues run through the arena SFX mix with voice limits and per-cue cooldowns.
- **Solo salvos.** A single discharge distributes one launcher's base damage budget over unique valid assignments. A smaller group gets fewer missiles. With no eligible locks the launcher fires one unguided missile. A shot consumes one cooldown and checks the shared projectile pool. A full pool prevents launch. The equipped build, damage rules and per-projectile critical rolls still apply.
- **Private rooms.** Protocol 3 carries player intent. The room simulates combat at 60 Hz and publishes 20 Hz snapshots with per-pilot tracking. The client estimates short travel delays using the interpolation interval and ping, capped at 240 ms. This cannot anticipate evasive maneuvers or provide historical rewind. The server validates launches and resolves damage. Rooms allow one guided target per launcher. Use matching browser and room builds. See [networking](crucible-network.md).

## Standard tuning

| Quantity | Default |
| --- | --- |
| Reference viewport and units | 1672 × 940 logical pixels, meters and seconds in the simulation |
| Primary frame | 136 × 128, 22 px bevel, 3 px white and 4 px lime, 36 px wings, 91 px gauge radius |
| Diamond and dots | 60 px diamond, 3.5 px outline, 20 px plus, three to seven tapered dots |
| Palette | `#F4FAFF` white, `#9DFF00` lime, `#8DFF00` diamond, `#FF453A` hostile, `#FFB52B` acquisition, `#FF2929` locked, `#55DFFF` shield, `#B875FF` special |
| Flight | 1800 m convergence, 105 ms forecast, 28/18 Hz frame and far response, 540 px separation cap |
| Alignment | 8 px entry, 14 px exit, 120 ms pulse, 400 ms repeat delay |
| Prediction | Intercept, 26 ms smoothing parameter, 10 s horizon, 120 Hz solve cap, acceleration off |
| Stock acquisition | 12 Hz search, 7500 m sensor before interference, 25.84° half-cone, 4100 m launcher range, 0.75 s lock |
| Multi-lock | Off, four tracks and four locks when enabled, up to eight in solo |
| Feedback | 140 ms marker, 60 ms aggregation, 55% targeting mix, diagnostics and glow off |

## Verification and extension

Run `npm run test:targeting` for simulation, protocol, motion and preference tests. With Vite running, use `npm run test:targeting:browser` and `npm run shots:targeting`. The latter writes 21 PNGs, `frames.json` and a gallery in `shots/targeting/`. `npm run test:targeting:webkit` requires Playwright with WebKit, optionally located through `PLAYWRIGHT_MODULE`. Set `CHROME_PATH` for a nonstandard Chromium installation.

The reference uses 37 fixed ticks with the stock lock duration. At 1672 × 940 the three centers measured (694, 508), (885, 405) and (1030, 382), matching the rounded centers sampled from the supplied 1672 × 941 artwork. KESTREL measured 759.00 m with 82.22% acquisition. The real hull, procedural debris, station, lighting, corner HUD panels and typography differ from the illustration. The live amber arc turns red on full lock.

Run `ARENA_GPU=1 npm run test:targeting:perf` for the hardware path. On the development M1 Max, headless Chrome 160 using ANGLE Metal, 1920 × 1080 High with adaptive resolution off, 45 warm-up frames and 300 measured frames per scene gave the following results.

| Scene | FPS | Update mean | Draw mean | Combined mean | Combined p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Crossing target | 60.00 | 0.040 ms | 0.108 ms | 0.148 ms | 0.2 ms |
| Four locks | 60.00 | 0.040 ms | 0.131 ms | 0.170 ms | 0.3 ms |
| 16 ships, mean 506 projectiles | 60.00 | 0.055 ms | 0.119 ms | 0.174 ms | 0.3 ms |

Times measure client targeting CPU work including canvas command submission. The existing radar, the fixed simulation and GPU completion are separate. The raw report is `shots/targeting/performance.json`. These runs used loopback, a virtual gamepad and browser automation. Test physical gamepads, variable refresh and real LAN jitter separately.

For new weapons, start with [weapon stats](../shared/WeaponStats.js), [launch behavior](../shared/Weapons.js) and the [solver](../shared/Interception.js). Test the predicted aim against a real shot. Add a presentation profile in [ReticleMotion](../src/arena/targeting/ReticleMotion.js) and geometry in [ReticleRenderer](../src/arena/targeting/ReticleRenderer.js). Add cosmetic values in [TargetingConfig](../src/arena/targeting/TargetingConfig.js) and mechanical experiments in [solo rules](../shared/TargetingConfig.js). Room support for new mechanics requires explicit server policy, validation and multiplayer tests.
