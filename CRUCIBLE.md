# The Crucible

**Open Space Combat Arena** is an experimental destination inside the Live Developer Workspace. The default match is a one-on-one fight against a bot. A separate Node process hosts real multiplayer. No account, campaign progress or external service is required.

![Eight ships fighting in the Crucible](docs/previews/crucible-combat.png)

## First flight

In the repository root, run `npm ci` if dependencies are missing. Then run the following command.

```sh
npm run arena
```

Open [the launch panel](http://127.0.0.1:8000/?lab=1&arena=crucible), or select **The Crucible** under **Pilot** or **Arena** in Testing Grounds. The `arena` parameter alone cannot unlock the lab. If Vite is already listening on port 8000, use that instance.

1. Choose a hull, class, build and two weapons. For a first match leave **Duel** selected and click **Launch solo**. The two ships face each other at 2.4 km. The first pilot to five kills wins, with a five-minute time limit.
2. Aim with the mouse or arrow keys. Fire at the lead marker with the left button. Keep a target near the reticle until lock completes, then right-click to launch a guided missile. Roll or break line of sight when you get a missile warning.
3. Press **F2** while flying to expose the workspace. Drag a slider or detach a category while continuing to steer. Try reducing **Flight → Stabilizers** or increasing **Combat → Projectile speed**. Press **F2** to hide the windows. Click the game or press **M** to capture the mouse.
4. For exploration, choose **Free Flight** and launch again. **Arena** has jump points for all [seven regions and the Black Anchor hangar](docs/crucible-world.md). From inside the hangar, follow the lit decks and turn vertically through the opening.
5. Choose **Exit arena** to return to the suspended Testing Grounds session. The original tuning, camera and window layout remain available.

## Private matches

Start the game as above. In a second terminal run `npm run arena:server`. Open two browser windows at the [arena URL](http://127.0.0.1:8000/?lab=1&arena=crucible). Each pilot chooses **Duel → Local / LAN duel** with `ws://127.0.0.1:8787`. One chooses **Host private room**. The second enters the eight-character code and chooses **Join room**. Both select **Ready**. The host can request a rematch, then both pilots ready up again.

For two computers, follow the [trusted LAN walkthrough](docs/crucible-network.md#two-computers-on-a-trusted-lan). It includes the build and preview commands, `npm run arena:lan`, the host address to use on both machines and checks for ports 8000 and 8787. Use this only on a private network. LAN traffic is unencrypted. The ordinary game and solo arena run without the match server.

## Controls

All directions are ship-relative. There is no automatic upright orientation. Under **Controls**, select a binding and press its replacement. Reusing a binding swaps the two actions. Save a preset to retain mappings.

| Action | Keyboard and mouse | Standard controller |
| --- | --- | --- |
| Forward, reverse, strafe | W / S and A / D | Left stick |
| Pitch and yaw | Mouse or arrow keys | Right stick |
| Ascend, descend | Space, left Ctrl | D-pad up, down |
| Roll | Q / E | LB / RB |
| Dodge roll | Double-tap A / D or press Z / X | D-pad left / right |
| Boost, brake | Left Shift, left Alt | LT, A |
| Primary, secondary | Left, right mouse | RT, B |
| Select in front, cycle | Middle mouse, Tab | X, Y |
| Rear view, reset camera | Hold C, press R | Hold View, click right stick |
| Menu, resume | Escape | Start |
| Release or capture mouse | M | — |
| Workspace | F2 or backtick | Click left stick for panel navigation |

With the controller in navigation mode, LB / RB change category. Use D-pad up / down to focus a field and left / right to adjust it. A selects and B returns. Keep controller navigation off for simultaneous controller flight and mouse editing. If pointer capture is unavailable, hold a mouse button and drag to steer. Mouse sensitivity, smoothing, invert Y, stick sensitivity, dead zone, vibration and double-tap are configurable.

| Workspace action | Shortcut |
| --- | --- |
| Mini panel, restore full panel | Shift+F2 |
| Solo pause, single tick, normal speed | F3, F4, Shift+F3 |
| Spectator, collision volumes | F6, F7 |
| Hide developer windows, clean view | F8, Shift+H |
| Recover default layout | Shift+Alt+0 |
| Undo, redo solo tuning | Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z |

**F2** keeps the simulation live. **Escape** pauses a solo match and sends neutral input in a network match. Shared matches keep running during inspection and menu use. **Camera** provides Chase, Close, Wide, First person and Spectator. Spectator uses flight controls for movement and leaves the ship vulnerable in multiplayer.

## Playtest setups

- **Training** provides stationary or drifting targets. Set drift and damage under **Opponents**. Pin **Combat** from **Diagnostics** for accuracy and damage per second.
- **Duel** uses one bot in solo or exactly two human seats in a room. **Match** controls time, kill limits, respawn delay, protection and equal loadouts. Turn off equal loadouts to compare builds.
- **Free-for-all** and **Team Deathmatch** support up to eight ships. In solo choose a bot count, then edit individual pilots under **Opponents**. For network games the host can reserve bot seats. At least two humans must participate. Set **Match → Team 1 size** before launching or hosting. Zero balances sides automatically. Set it to two with eight ships for a 2-vs-6 test.
- **Stress** supports up to 23 bots plus the pilot in solo. The simulation bounds projectiles at 512. High fire rates can exhaust that pool.
- **Flight**, **Classes**, **Combat** and **Custom** tune the shared simulation. See [flight, weapons, builds and bots](docs/crucible-simulation.md) for the 22 m ship scale, assist models, timings, damage rules and supported automatic modifiers. Solo can slow time to 0.1× or raise it to 5×.
- **Arena** changes the seed, radii, densities, scale, damage, sensing and boundary rules. Rebuilding the geometry resets damaged cover. A smaller active sphere can leave outer landmarks outside the boundary. Use **Match → Recover ship** in solo.
- **Visuals** offers Low, Medium, High, Ultra and Custom. Lower the pixel ratio cap or bloom first if rendering is slow. Adaptive resolution can reduce the backing buffer under load. Cosmetic distance and detail controls retain solid cover and the Ghost Veil. Reduced motion and flash strength are separate.
- **Diagnostics** shows frame times, geometry, effects, AI and network counters. Pin **Frame**, **World**, **Combat** or **Network** to keep them visible during flight. Use **Workspace** to reserve dock space, reset layout or save an experimental preset. Export downloads JSON. Paste JSON into the field and choose **Import** to validate and apply a preset. A preset contains configuration, controls and loadout. Live ships, match scores, room codes and campaign inventory are excluded.

## Implementation map

| Area | Files and responsibilities |
| --- | --- |
| Entry and return | [main.js](src/main.js), [TestingGrounds.js](src/core/TestingGrounds.js), [TestingGroundsPanel.js](src/ui/TestingGroundsPanel.js) and [TestingInspector.js](src/core/TestingInspector.js) gate entry, load the arena on demand and prevent the suspended lab from taking inputs. |
| Rendering and lifetime | [Game.js](src/core/Game.js) routes updates and viewport changes. [ArenaController.js](src/arena/ArenaController.js) owns a separate scene and simulation, borrows the renderer and restores postprocessing, input and audio on exit. |
| Live tools | [WorkspaceWindows.js](src/ui/WorkspaceWindows.js) and [testing-grounds.css](src/ui/testing-grounds.css) support both desktops. [ArenaPanel.js](src/arena/ArenaPanel.js), [Settings.js](src/arena/Settings.js) and [arena.css](src/arena/arena.css) implement arena controls. Layout and presets use `riftpirates-crucible-layout-v1` and `riftpirates-crucible-presets-v1`. |
| Pilot and presentation | [src/arena](src/arena) contains ArenaInput, ArenaCamera, ArenaHUD, ArenaEffects and ArenaAudio. The submix uses the game's decoded bank and volume controls. The environment modules own the procedural sky, landmarks and instance buffers. |
| Shared rules | [shared](shared) contains Config, Simulation, Flight, Weapons, Spawns, Bots and World. A fixed 60 Hz simulation owns ship state, sweeps, cover and outcomes independently of rendering. The client and server construct the same seeded world. |
| Multiplayer | [server](server) contains the WebSocket listener and room lifecycle. [protocol.js](shared/protocol.js) constrains inputs and mutable settings. [Network.js](src/arena/Network.js) predicts local movement, reconciles inputs and interpolates remote poses from 20 Hz snapshots. The server controls damage and scores. |
| Tooling | [package.json](package.json) and its lockfile declare `ws` as a runtime dependency. Six `tests/crucible-*.mjs` scripts cover the world, simulation, browser, network, multiplayer and performance. |

The normal campaign save is never used to store arena settings, progression or awards. Solo and network matches have separate state. Closing the arena disconnects the socket and disposes its visual effects, audio sources, input handlers and windows.

## Verification

Keep Vite running. These commands use the repository's Puppeteer approach. The browser suites launch Chrome locally. Set `CHROME_PATH` to the Chrome executable if it is outside the standard macOS path and `RIFT_TEST_URL` to override the Vite URL. Network tests start a temporary loopback match server on a free port.

```sh
npm run build
npm run test:arena
npm run test:arena:network
npm run shots:arena
npm run test:arena:perf
```

The first arena suite checks deterministic simulation, flight corridors, collisions, destruction, input, live edits, exits and save isolation. The network suite runs Node clients followed by two independent Chrome processes. Run it before the gallery command to include a multiplayer frame. Open `shots/crucible/index.html` for full-size captures. Gallery tests stage solo camera poses and combat moments using simulation ticks, then capture the rendered game. The multiplayer shot comes from the live duel.

The following commands reproduce the accelerated runs. For the production measurements, `npm run build` was followed by `npx vite preview --host 127.0.0.1 --port 8131 --strictPort` in a separate terminal.

```sh
export RIFT_TEST_URL=http://127.0.0.1:8131/
export ARENA_GPU=1 ARENA_WIDTH=1920 ARENA_HEIGHT=1080 ARENA_QUALITY=High
ARENA_WARMUP=30 ARENA_FRAMES=300 npm run test:arena:perf
npm run test:arena:network
npm run shots:arena
```

### Results on the development Mac

The production build, `npm test` and the `test:lab`, `test:workspace`, `test:menu`, `test:ships`, `test:combat`, `test:render`, `test:controllers`, `test:audio`, `test:pause`, `test:economy`, `test:ultra` and `test:ultra-audio` suites passed. The baseline had no confirmed gameplay failure. The default Chrome path was absent. Existing tests with a hard-coded path used a temporary Puppeteer launcher override for the installed Chrome for Testing. One baseline Final Escape run was interrupted by a development reload and passed on an isolated checkout. Existing tests are unchanged.

Verified in the arena tests were a full vertical loop and inversion, flight across frame rates, swept fast hits, cover, weapon families, team scores, recharges, bot behavior, respawns, and scene teardown. Chrome exercised keyboard, pointer capture and five consecutive live edit and recapture cycles per run, a simulated standard controller, metric pins, editing while flying and preservation of the lab and save. The two-browser duel replicated movement and rotation, rejected a fabricated local score, damaged shields and hull, awarded kills, respawned and finished a rematch with the other pilot winning. Independent Node clients exercised eight-player free-for-all, two humans plus six bots in balanced and uneven team combat, delayed input by 65 ms, reconnect, host transfer, lobby readiness and unauthorized requests.

### Measured frame times

Headless Chrome 160 used ANGLE Metal on the Apple M1 Max. Both the viewport and drawing buffer were 1920 × 1080 at High with adaptive resolution disabled. The table uses 300 animation-frame intervals per scene after 30 warm-up frames. Times are milliseconds. The simulation column includes input handling. Calls and triangles are mean WebGL counts per frame.

| Scenario | FPS | Mean | P50 | P95 | P99 | Simulation | Calls | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Free flight | 60.00 | 16.67 | 16.7 | 18.3 | 19.3 | 0.07 | 60 | 210,063 |
| Shatterbelt | 60.01 | 16.66 | 16.6 | 18.2 | 19.0 | 0.07 | 55 | 187,974 |
| Black Anchor hangar | 60.00 | 16.67 | 16.7 | 18.3 | 18.9 | 0.07 | 61 | 215,581 |
| Rift Heart | 60.02 | 16.66 | 16.7 | 18.6 | 19.6 | 0.06 | 61 | 210,279 |
| Bot duel | 60.01 | 16.66 | 16.7 | 18.3 | 19.2 | 0.12 | 62 | 224,953 |
| Eight ships | 60.00 | 16.67 | 16.7 | 17.4 | 17.6 | 0.18 | 67 | 283,834 |
| Projectile stress | 60.00 | 16.67 | 16.7 | 17.5 | 17.8 | 0.42 | 70 | 333,460 |
| Maximum effects | 60.00 | 16.67 | 16.7 | 17.7 | 18.1 | 0.42 | 71 | 389,255 |

- The two stress scenes use 16 ships and accelerated fire. Maximum effects adds eight synthetic explosions every third frame through the real effect pool. It reached 512 active projectiles and 2,200 particles. The measured simulation took under half a millisecond on average. The runs were paced near 60 Hz and do not establish uncapped throughput or isolate GPU time.
- The separate two-browser loopback opening measured 60 FPS per client over about two seconds. P50 was 16.7 ms and P99 was 16.8 ms on both. These were stationary opening frames before the combat checks.
- Across four exit and re-entry cycles the renderer returned to 51 geometries and 17 textures after every exit, and 76 and 18 after each re-entry. Exits took 12–19 ms and entries 88–100 ms including frame waits. This checks for accumulating scene resources over four cycles only.
- An independent software smoke test used SwiftShader, Low, 960 × 540 CSS pixels and a 672 × 378 drawing buffer. It measured 3.71–10.23 FPS over 20 intervals per scene under concurrent test load. Use the hardware results above for this Mac. The raw reports are in `shots/crucible/performance.json`, `performance-software.json` and `duel-performance-gpu.json`.

## Limits and next priorities

1. **Validate physical devices.** Both browsers ran on one Mac. Two computers on a real LAN, physical controller hot-plug and rumble still need hands-on checks. Measure longer fights under Wi-Fi jitter and packet loss. The eight-client test used Node clients. There is no verified 16-player networking, internet service or historical target rewind.
2. **Refine navigation and balance.** Bots use local probes and can lose a target inside a wreck. Add route planning through interiors, then playtest class matchups, aim assistance and spawn fairness with human pilots. Individual bot team editing during a round is available in solo. Network team sizes are fixed at room creation.
3. **Extend environmental detail selectively.** Large structures use conservative compound collision volumes. Small details and energy motion are decorative. Breakable rocks, gravity, pulse damage and sensor interference are the current interactive experiments. Broader structural destruction, simulated distant fleets and moving large-scale hazards remain future work.
4. **Profile longer sessions.** Repeat at native display resolution with real players and check input latency, heap growth, frame pacing and audio balance. The short headless runs and automated audio checks cannot establish subjective handling or mix quality.
5. **Keep builds isolated.** Seven automatic numeric modifiers are adapted for the Custom preset. Campaign-specific procs, timed synergies, economy and progression are outside this experiment. Extend the stat adapter and tests before enabling any more cards.
