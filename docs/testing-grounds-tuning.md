# Testing Grounds tuning panel

The Testing Grounds is an isolated developer session. Click the hidden skull on the title screen, enter `brimby`, then use F2 to toggle the console. A `?lab=1` URL remains available for automated QA.

## Safety model

- Solo combat overrides require `TestingGrounds.active`. The optional match adapter allows local visual controls only.
- Entering or leaving the lab resets temporary values to authored defaults.
- Normal saves, progression, scores, scrap, clears, and player settings are never written by the panel.
- Named presets use the separate `riftpirates-testing-tuning-v1` local-storage record and are written only after **Save**.
- **Apply to Game Defaults / Review** produces a source-owner and suggested-code review artifact. It does not rewrite production constants.
- Import validates known keys against schema ranges, ignores unknown keys, and rejects newer schema versions.

## Adding a tuning parameter

1. Add one entry to `src/core/TuningRegistry.js`. Prefer a multiplier so the owning production config stays canonical.
2. Read it at the narrowest runtime boundary with `game.testing?.getTuning('key') ?? 1` (or a zero fallback for additive values).
3. Define lifecycle behavior in `timing()`. Capacity changes need a percentage policy. Projectile and enemy spawn values may apply only to new instances. Use the extended bounds map only for explicitly safe experiments.
4. Add a registry normalization test and a browser assertion proving the control changes runtime behavior.
5. Document the production owner below if the value may graduate into normal defaults.

The UI is schema-generated. A connected entry automatically gets a slider, numeric input, tooltip, reset control, category reset, search, presets, import/export, and change highlighting.

## Production owners

| Category | Runtime owner | Authored default owner |
| --- | --- | --- |
| Player movement and resources | `Player` | `src/player/Player.js` (`BASE_STATS`, roll constants) |
| Player weapon output | `PlayerWeapon`, `ProjectilePool` | `src/config/weapons.js`, `BASE_STATS` |
| Enemy durability and attacks | `EnemySpawner` / pooled `Enemy` | `src/enemies/EnemyTypes.js` |
| Bloom and render scale | `Game`, renderer | encounter mood values and adaptive resolution |
| Particles and trails | `ParticlePool`, `EngineTrail` | their fixed pool/profile constants |
| Rewards, XP, score, and Heat | corresponding systems | `ScrapSystem`, `XPSystem`, `ScoreSystem`, `RiftHeatSystem` |

## Current behavior notes

The [workspace manual](../TESTING_GROUNDS.md) covers device ownership, layout controls and exact shortcuts.

- Enemy health changes affect newly spawned enemies. Existing enemies retain current/max health to prevent silent mid-fight healing or kills.
- Projectile speed, lifetime, and size affect newly fired projectiles. Existing projectiles retain launch values.
- Capacity controls preserve the player's current percentage as closely as possible.
- Render scale is clamped and restored on lab exit.
- Particle count stays bounded by production pools; values above 1 never allocate an unbounded effect.
- Debug gizmos are render-only pooled geometry. They are not targets, colliders, projectiles, save data, or score sources.

## Mechanics intentionally not represented

The panel does not expose disconnected controls for systems the game does not have:

- weapon recoil, magazine size, reload time, hitscan spread, or ammo economy;
- physics mass, tire-style friction, gravity, or rigid-body collision impulses;
- navmesh detection radius, pathfinding cost, cover selection, or AI perception memory;
- shadow-map distance or an unrelated rendering pipeline;
- arbitrary boss scripting values whose mutation would violate encounter state invariants.

If one is implemented later, add its production system first, then register and verify the tuning entry. Never add a UI-only value.

## Workspace ownership

- `TestingGrounds` owns session state. Never branch flight, game audio or simulation on `panelOpen`. `Game.update` polls inputs once, then drives the shared `advanceSimulation` path. `TestingGrounds.step` calls it once per requested tick. Cinematics, shops and ordinary pause retain their own gates.
- `Input` resolves keyboard, mouse and pad ownership. The controller belongs to flight unless explicitly transferred to the panel. Bind new flight actions at the device boundary and keep text-entry behavior native.
- `TestingGroundsPanel` retains the original catalogues and session access. `WorkspaceWindows` moves the existing section nodes between owners. Register new sections and control bindings in `WorkspaceControls`. Route repeated controls through the shared runtime setter and use incremental keyed refreshes.
- `LabExperiments` records bounded settings history and approximate solo scenarios. `LabMetrics` receives combat events and supplies inexpensive periodic samples. `TestingInspector` separates the presentation camera from the gameplay rig and resolves selection against live pools.
- Geometry is stored in CSS pixels. The viewport must be derived from dock insets before resizing WebGL and HUD surfaces. Geometry changes never drive simulation state.
- `npm run test:workspace` covers ownership, dragging, every resize handle, viewport projection, multi-panel persistence and simulated controller tuning. The [developer guide](../TESTING_GROUNDS.md) lists all bindings and layouts.
