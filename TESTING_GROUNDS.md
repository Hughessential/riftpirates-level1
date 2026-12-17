# Rift Pirates live developer workspace

Run `npm start` and open [Testing Grounds](http://localhost:8000/?lab=1). Use `?lab=unlock` to expose the title and pause entries without starting a run. The normal title also accepts the existing skull click and hidden access word. F2 and backtick require developer access. Ultra keeps its own authorization.

A new solo test starts in **LIVE** with god mode, infinite boost, and three immortal damage targets. Entering from a campaign replaces that run. Closing the window leaves the test session, simulation mode, controls and audio policy intact. **Exit lab** returns to the title. Test scores, ship selection, identity, clears and scrap stay out of campaign saves.

## Fly and tune

1. Choose **Weapons** from the section selector. Hold the controller's left stick and RT. Move the **Player damage** or **Player fire rate** slider with the mouse. Existing bolts keep their launch values. Subsequent volleys use the new values.
2. Select **Projectiles** for count, size, spread, speed, lifetime, piercing, homing and splash. **Movement** includes boost, dodge, and the width and height of the ship’s flight area. **Enemies** changes AI movement, burst aggression, attack cadence and aim. Escape flight plans and scripted boss patterns stay authored. **Graphics** includes trail, light, fog, stars and bloom. **Effects** has color pickers, HEX and RGB, sound previews, bursts and Black Armor.
3. Select **Combat**, click the diagonal arrow to detach it and drag its title bar. Pin individual readings to the HUD with the diamonds. Open **Flight** or **Performance** for additional live metrics. Reset period starts a fresh measurement without changing gameplay.
4. Press F3 to pause. Choose **Inspector**, select a bolt, then follow it. F4 advances 1/60 s. Use the three-dot menu for five or ten ticks, speed entry, player repair, encounter restart and clearing enemies, projectiles or effects.

### Modes and ownership

| Mode | Simulation | Controls |
| --- | --- | --- |
| LIVE | Running at the selected speed | Flight with keyboard, mouse and controller while editing |
| PAUSED | Held, with explicit stepping | Editing and real-time inspection camera |
| INSPECT | Running | Keyboard and mouse flight suspended. Controller flight can stay enabled |

Click **Inspect** again to return to live flight. Play resumes the running mode used before pausing. Normal game pause, shops, death and cinematics keep their own rules. The lab clock shows elapsed simulation seconds and the number of world updates. Each manual tick is fixed. Real-time updates split scaled time into slices of at most 1/60 s, with a 50 ms real-frame cap inherited from the game. Rendering and input polling occur once per display frame. On a slow renderer, the game clock can fall behind wall time.

Use WASD or arrows, Shift for boost, Q/E or double taps to roll, Space to fire, F to lock, C to brake, 1 for Black Armor and 2 for authorized Ultra. In the lab, primary mouse hold aims and fires, dragging also steers, secondary drag looks around and wheel adjusts flight camera distance. M releases or restores mouse flight. No pointer lock is needed. Text entry owns typing. Buttons and sliders allow keyboard flight while reserved navigation keys adjust the focused control.

Under **Workspace**, switch keyboard, mouse and controller flight independently. The controller defaults to gameplay. The mapped Back action (normally B) explicitly transfers it to panel navigation and back. In navigation, stick or D-pad moves focus, A selects, left/right adjusts a control and LB/RB changes tabs. Release sticks and triggers after leaving a menu. Controller disconnect pauses solo play.

Music follows simulation pause and ordinary game/background pauses. **Pause music & mute effects** independently silences the workspace. Sound previews follow the game's SFX settings. Music plays at its authored tempo. Final Escape holds and seeks its synchronized recording during speed study.

### Shortcut reference

| Binding | Action |
| --- | --- |
| F2 or backtick | Toggle the workspace |
| Escape | Hide an open workspace outside typing and game menus |
| Shift F2 | Minimize or restore |
| F3 / Shift F3 | Pause or resume / restore 1× speed |
| F4 | Advance one paused tick |
| F6 | Toggle free and gameplay cameras |
| F7 | Toggle hitboxes |
| F8 | Hide or show developer UI |
| M | Toggle flight mouse and developer cursor |
| Shift H | Hide or restore all gameplay and developer UI |
| Shift X | Toggle click-through. The recovery button stays clickable |
| Option/Alt Shift 0 | Restore the default layout, including after an unusable import |
| Command/Ctrl K | Search tuning |
| Command/Ctrl Z / Shift Command/Ctrl Z | Undo / redo developer edits |

Use **?** for searchable bindings. Click a key and press a free letter, digit, bracket, function key or supported Shift / Option combination. The browser or OS may reserve some function keys. Backtick and Option/Alt Shift 0 remain fallback commands. Native undo and ordinary typing stay in editable fields.

## Arrange the desktop

- Move any window by its header and resize from every edge and corner. Double-click the header to maximize or restore. Pin keeps a window above unpinned windows. The split rectangle in each title bar opens docking, opacity, reset and previous-position controls.
- Choose left, right, top or bottom. Overlay keeps the full game view. **Reserve dock space** adjusts the game surface, projection, renderer, postprocessing, HUD and pointer coordinates. Minimizing or hiding releases space. Undock from the same menu.
- Use the section selector or the scrollable tab row. The arrow beside the selector detaches the active section. Each section has one owner. Return puts it back and selects it. Closing a detached window returns the section to the tab list. **Close all panels** rejoins the sections and hides the workspace.
- The minimized toolbar has play/pause, step, speed, god mode, infinite boost, ship repair, restart and FPS. Choose its controls under **Workspace** or enable the tiny strip. The window restore icon stays available.
- Star any tuning row to add it to **Quick tuning**. Its picker also offers simulation speed, spawns and common actions. Use the up/down buttons to reorder and × to remove. The same parameter in different views always edits one runtime value.
- **Workspace** includes Flight testing, Weapon lab, Augment lab, VFX studio, PvP testing, Performance, Cinematic and Custom. Select a layout and press **Load**. Use a new name and **Save layout** for a personal copy. Custom starts from Quick tuning. Appearance, docking, snapping, offscreen allowance, pins, favorites, collapsed tuning categories, active section and window geometry are local to the layout.
- The last workspace is stored automatically under `riftpirates-workspaces-v1`. JSON export and import use the versioned `rift-workspace` format. Only recognized controls and bounded geometry are accepted. Import replaces the current layout. Reset layout and Option/Alt Shift 0 recover a usable default. Saved layouts are separate from tuning, builds, shortcuts and campaign data.

## Edit a build or scenario

**Pilot** manages all six cosmetic hulls, current hull, shield, boost, XP and level 1–18. God mode blocks ordinary combat damage. Test damage and Break shield bypass god mode. Restore repairs resources. Restore after death reloads the encounter.

**Augments** filters all 75 powers by name, effect, category and rarity. Set 0–50 stacks, toggle an effect without forgetting its rank, randomize, clear or restore the previous build. Recalculation preserves compatible state, including active projectiles and temporary effects. Resources are capped at the new maximum. Enable **Refill when maximum changes** to refill instead. Tuning capacity multipliers normally preserve the current fraction. Restore intentionally resets block and rescue charges.

**Ship stats** shows the resulting sheet and primary weapon output, including active contextual multipliers. Flat changes include capacity and XP bonuses. Percentage changes summarize the relative build increase for multiplicative stats. The last multiplier reconciles the sheet with current tuning, temporary multipliers and caps. High cadences fold excess damage into the bounded firing rate. Critical rolls, secondary procs and individual target mitigation still affect actual hits.

**Tuning** searches the registry. Hover a row for its description. Sliders, number fields, arrows, +/−, Shift for large increments and Option/Alt for fine increments share the same validation. Option-drag a continuous range to adjust with finer precision. Double-click a number to edit. Changed rows show original and effective values. **Experimental limits** extends selected ranges while retaining fixed pool and numeric limits. The row identifies live, next-shot and next-spawn behavior. **Reset All** restores the registry, colors and session overrides including input, speed and pilot settings. It keeps the running mode, build, camera and workspace. Scene and phase loading explicitly rebuild the encounter.

- Undo history is local to the solo session and holds up to 100 edits. A continuous slider gesture is one change. Undo covers tuning, colors, overrides and build edits. Spawns, direct damage, movement, purchases and time are outside this history.
- **Tuning** saves named tuning snapshots. Load, compare against current, reset by category, export/import JSON or generate a source-owner review. Review never rewrites the game. **Augments → Build presets & solo scenarios** saves ranks separately, compares a saved build with the current build at the current level, and can recall an approximate scenario.
- Scenario recall restarts an encounter with recorded ship, level, resources, position, velocity, ranks, tuning, camera and supported enemy placements. It does not restore random state, pending salvos, status timers, exact encounter progress, locks or transient effects. There is no simulation rewind.
- **Arena** loads approaches, towers, the Inhibitor, Admiral phases and Final Escape, replays boss intros, spawns enemies, dummies, scrap, bullet fans and asteroids, and previews endings. Scene loads clear previous callbacks, enemies and effects. Freeze ships holds enemy ships while boss patterns continue. The test wallet and progression never bank.

## Inspect and measure

Free camera uses WASD, Q/E for elevation, drag to look and wheel to move. Orbit and follow use drag and wheel to adjust angle and distance. Follow a selected object, player, enemy or projectile. Fixed holds the pose and cinematic orbits the player. The developer camera moves on real time, independently of the flight rig. **Capture PNG** saves the rendered canvas without HTML, reticle or lab gizmos.

Use **Inspector** to cycle objects or enable selection on the canvas. Right drag moves the camera when click selection is on. Enable spawn markers to pick a destination. Available controls depend on the selected object. Scripted boss targets are read-only. Freeze holds an object's update, while other actors, collisions and timers may still affect it. Rotation of moving ships can be overwritten by flight or AI. Pause or freeze to hold the pose. **Debug** shows the flight limits, shot range, enemy formation destinations, current aim lines, velocity vectors and collision geometry. The game uses scripted formations and does not have a navigation mesh. Overlays do not participate in collisions or targeting.

Combat DPS uses a rolling two-second simulation window. Accuracy counts distinct fired bolts landing at least once. Piercing can produce multiple impacts. Enemy time to kill starts at the first recorded hit. Performance counts pooled particles, flashes, arcs, WebGL submissions across compositor passes and available renderer object counts. Simulation cost excludes presentation. Metric views and HUD pins refresh at 4 Hz.

### The Crucible and multiplayer

Select **The Crucible** in **Pilot** or **Arena**, or open [the development URL](http://127.0.0.1:8000/?lab=1&arena=crucible). The arena suspends the current lab encounter. **F2** opens live controls while flying. **Exit arena** restores the encounter, inspector and original workspace. The arena has its own layout, presets and control bindings. See [the pilot and developer guide](CRUCIBLE.md).

**F2 → Targeting** opens a live, detachable panel with geometry, aiming, tracking, sounds, presets, drills and profiling. **F1 → Targeting** adjusts the pilot's preferences. Start **Reference flight · 82%** to inspect the sight in a paused solo match. **F3** resumes. See the [targeting playtest guide](docs/crucible-targeting.md).

Private Crucible matches use a [dedicated authoritative server](docs/crucible-network.md). Pause, single-step, time scaling and solo recovery commands are disabled in multiplayer. The server validates host edits. The existing `game.testing.attachSession({ metrics() { return {...}; } })` adapter remains available for other integrations outside solo testing. Detach with `attachSession(null)` before entering the arena.

### Validation

Start Vite first. Run `npm run test:lab` and `npm run test:workspace`. The workspace suite uses Puppeteer, browser keyboard and mouse events, and a virtual standard controller. It tests simultaneous flight, fire and tuning with controlled ticks and repeats a damage edit on the ordinary WebGL animation loop. Set `CHROME_PATH` for a different Chrome installation and `RIFT_TEST_URL` for a different local URL. It writes ten screenshots and CPU measurements under `shots/workspace/`. The performance comparison times repeated UI samples and game updates with GPU submission suppressed. It does not measure hardware frame-rate impact. See the [extension guide](docs/testing-grounds-tuning.md) for runtime ownership.
